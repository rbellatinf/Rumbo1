import { createPool, type Pool, type RowDataPacket } from "mysql2/promise";
import { catalogPreview } from "./published-catalog";

const globals = globalThis as typeof globalThis & {
  rumboPool?: Pool;
  rumboMigration?: Promise<void>;
};

function getPool(uri: string) {
  const url = new URL(uri);
  if (url.protocol !== "mysql:" || !["127.0.0.1", "localhost"].includes(url.hostname)
      || !/^\/(?:u\d+_)?rumbo$/.test(url.pathname)) {
    throw new Error("Unexpected catalog database");
  }
  return globals.rumboPool ??= createPool({
    host: "127.0.0.1", port: Number(url.port || 3306),
    user: decodeURIComponent(url.username), password: decodeURIComponent(url.password),
    database: url.pathname.slice(1), charset: "utf8mb4", connectTimeout: 5000,
    connectionLimit: 4, queueLimit: 20, maxIdle: 2, idleTimeout: 30000,
  });
}

// Bootstrap only the dedicated Rumbo database. Multiple Node processes may start together.
async function initialize(pool: Pool) {
  const db = await pool.getConnection();
  try {
    await db.query(`CREATE TABLE IF NOT EXISTS rumbo_catalog_migrations (
      version_id VARCHAR(80) PRIMARY KEY, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    await db.query(`CREATE TABLE IF NOT EXISTS rumbo_catalog_products (
      slug VARCHAR(160) PRIMARY KEY, name VARCHAR(255) NOT NULL, city VARCHAR(150) NOT NULL,
      country VARCHAR(150) NOT NULL, image_url TEXT NOT NULL, duration_label VARCHAR(100) NOT NULL,
      tag VARCHAR(120) NOT NULL DEFAULT '', included_json TEXT NOT NULL, short_description TEXT NOT NULL,
      status VARCHAR(20) NOT NULL DEFAULT 'draft', sort_order INT NOT NULL DEFAULT 0,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX listing(status, sort_order)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    await db.beginTransaction();
    const version = "public-catalog-20261220";
    try {
      await db.execute("INSERT INTO rumbo_catalog_migrations(version_id) VALUES (?)", [version]);
    } catch (error) {
      if ((error as {code?: string}).code !== "ER_DUP_ENTRY") throw error;
      await db.rollback();
      return;
    }
    const [existing] = await db.query<RowDataPacket[]>("SELECT slug FROM rumbo_catalog_products LIMIT 1");
    if (!existing.length) {
      for (const [index, p] of catalogPreview.packages.entries()) {
        await db.execute(`INSERT INTO rumbo_catalog_products
          (slug,name,city,country,image_url,duration_label,tag,included_json,short_description,status,sort_order)
          VALUES (?,?,?,?,?,?,?,?,?,'published',?)`, [
          p.id, p.destination, p.city, p.country, p.image, p.duration, p.tag,
          JSON.stringify(p.included), p.summary, index + 1,
        ]);
      }
    }
    await db.commit();
  } catch (error) {
    await db.rollback();
    throw error;
  } finally {
    db.release();
  }
}

export function hasCatalogDatabase() {
  return Boolean(process.env.DATABASE_URL?.trim());
}

export async function readCatalog() {
  const uri = process.env.DATABASE_URL?.trim();
  if (!uri) return { mode: "unavailable", message: "La conexión al catálogo MySQL no está configurada.", packages: [] };
  try {
    const pool = getPool(uri);
    globals.rumboMigration ??= initialize(pool).catch(error => {
      globals.rumboMigration = undefined;
      throw error;
    });
    await globals.rumboMigration;
    const [rows] = await pool.query<RowDataPacket[]>(`
      SELECT slug, name, city, country, image_url, duration_label, tag, included_json, short_description
      FROM rumbo_catalog_products WHERE status='published' ORDER BY sort_order, slug`);
    return {
      mode: "mysql",
      message: "Catálogo de consulta. Las fechas, los precios y las reservas aún no están disponibles.",
      packages: rows.map(row => {
        const items: unknown = JSON.parse(row.included_json || "[]");
        return {
          id: String(row.slug), destination: String(row.name), city: String(row.city),
          country: String(row.country), image: String(row.image_url), duration: String(row.duration_label),
          tag: String(row.tag), summary: String(row.short_description),
          included: Array.isArray(items) ? items.filter((v): v is string => typeof v === "string") : [],
          provider: "Rumbo", bookable: false, imagePosition: "center", price: "",
          previousPrice: "", rating: "", reviews: "",
        };
      }),
    };
  } catch (error) {
    const code = (error as {code?: string}).code;
    console.error("Rumbo catalog unavailable", code && /^[A-Z0-9_]+$/.test(code) ? code : "DB_ERROR");
    return { mode: "unavailable", message: "El catálogo no está disponible temporalmente. Vuelve a intentarlo en unos minutos.", packages: [] };
  }
}
