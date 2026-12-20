"""Validate a trusted Rumbo export offline. --restore uses the rumbo_neon libpq service.
Configure a direct Neon host, empty database and credentials via pg_service.conf and .pgpass.
Requires Python 3.12+ and PostgreSQL 18 clients for the restore only.
"""
import argparse
import gzip
import os
from pathlib import Path
import re
import subprocess
import tarfile
import tempfile

TABLES = ("rumbo_accounts", "rumbo_catalog_products", "rumbo_booking_requests",
          "rumbo_booking_payments", "rumbo_commissions")


def unpack(path, target):
    with gzip.open(path) as stream:
        while stream.read(1024 * 1024):
            pass
    with tarfile.open(path, "r:gz") as archive:
        files = set()
        for item in archive:
            if item.isdir():
                continue
            name = Path(item.name)
            if (not item.isfile() or name.parent.name != "rumbo_production"
                    or name.name in files or not re.fullmatch(r"toc\.dat|\d+\.dat", name.name)):
                raise ValueError("Unexpected archive member")
            files.add(name.name)
            with archive.extractfile(item) as source, (target / name.name).open("xb") as out:
                while chunk := source.read(1024 * 1024):
                    out.write(chunk)
    toc = (target / "toc.dat").read_bytes()
    refs = {x.decode() for x in re.findall(rb"\b[0-9]+\.dat\b", toc)}
    if (not toc.startswith(b"PGDMP") or not refs or refs != files - {"toc.dat"}
            or any(table.encode() not in toc for table in TABLES)):
        raise ValueError("Incomplete Rumbo archive")
    print(f"Archive validated: {len(refs)} data files")


def restore(target):
    env = dict(os.environ, PGSERVICE="rumbo_neon", PGSSLMODE="verify-full",
               PGSSLROOTCERT="system", PGCONNECT_TIMEOUT="15")
    for key in ("PGHOST", "PGUSER", "PGPASSWORD", "PGDATABASE", "PGPORT", "PGOPTIONS"):
        env.pop(key, None)

    def sql(query):
        return subprocess.check_output(
            ["psql", "-XwAtq", "-v", "ON_ERROR_STOP=1", "-c", query],
            env=env, text=True).strip()

    if " 18." not in subprocess.check_output(["pg_restore", "--version"], text=True):
        raise RuntimeError("Use PostgreSQL 18 clients")
    if sql("SELECT current_setting('server_version_num')::int >= 180000 AND "
           "NOT EXISTS (SELECT FROM pg_class WHERE relnamespace='public'::regnamespace)") != "t":
        raise RuntimeError("Require PostgreSQL 18+ with empty public schema")
    subprocess.run(["pg_restore", "--list", str(target)], check=True, stdout=subprocess.DEVNULL)
    subprocess.run(["pg_restore", "-w", "--dbname=service=rumbo_neon",
                    "--single-transaction", "--no-owner", "--no-acl", str(target)],
                   env=env, check=True)
    for table in TABLES:
        print(table, sql(f"SELECT count(*) FROM public.{table}"))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--restore", action="store_true")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as folder:
        unpack(args.archive, Path(folder))
        if args.restore:
            restore(Path(folder))
