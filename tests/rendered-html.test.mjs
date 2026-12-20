import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "node:http";
import { once } from "node:events";
import next from "next";

const developmentPreviewMeta =
  /<meta(?=[^>]*\bname=["']codex-preview["'])(?=[^>]*\bcontent=["']development["'])[^>]*>/i;

test("renders Rumbo metadata using the production Next.js build", async (t) => {
  const app = next({ dev: false, hostname: "127.0.0.1" });
  await app.prepare();
  const server = createServer(app.getRequestHandler());
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await app.close();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const response = await fetch(`http://127.0.0.1:${server.address().port}/`, {
    headers: { accept: "text/html" }, signal: AbortSignal.timeout(20000),
  });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);
  const html = await response.text();
  assert.match(html, developmentPreviewMeta);
  assert.match(html, /<title>Rumbo/);
  assert.doesNotMatch(html, /\.onrender\.com/);
  if (!process.env.RUMBO_API_URL) {
    const result = await fetch(new URL("/api/catalog", response.url));
    assert.equal(result.status, 200);
    const catalog = await result.json();
    assert.equal(catalog.mode, process.env.DATABASE_URL ? "mysql" : "snapshot");
    assert.match(result.headers.get("cache-control"), /no-store/);
    assert.equal(catalog.packages.length, 14);
    assert.equal(new Set(catalog.packages.map(p => p.id)).size, 14);
    for (const p of catalog.packages) {
      assert.equal(p.bookable, false);
      assert.ok(!p.price && !p.variantId && !p.capacity);
      assert.ok(html.includes(p.destination));
    }
    assert.doesNotMatch(html, /Reintentando automáticamente|Rumbo API no está configurada|>Reservar</);
  }
});
