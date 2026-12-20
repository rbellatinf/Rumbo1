import { pathToFileURL } from "node:url";
// WEB_ORIGIN and API_ORIGIN must point at the two staging applications.
import assert from "node:assert/strict";
export async function smoke(web, api, request = fetch) {
  for (const origin of [web, api]) {
    const url = new URL(origin);
    assert.equal(url.protocol, "https:");
    assert.equal(url.origin, origin);
    assert(!/(^|\.)onrender\.com$/.test(url.hostname));
  }
  async function get(origin, path) {
    const response = await request(origin + path, {
      redirect: "error", signal: AbortSignal.timeout(20000), cache: "no-store"
    });
    assert.equal(response.status, 200, path + " returned " + response.status);
    return response;
  }
  if (api !== web) {
    const health = await (await get(api, "/health")).json();
    assert.equal(health.service, "rumbo-native-front");
    assert.equal(health.status, "ok");
  }
  const html = await (await get(web, "/")).text();
  assert.match(html, /rumbo/i);
  assert.doesNotMatch(html, /\.onrender\.com/i);
  const data = await (await get(web, "/api/catalog")).json();
  assert.equal(data.mode, "mysql", "Catalog must use Hostinger MySQL");
  assert(Array.isArray(data.packages));
  assert(data.packages.every(p => typeof p.id === "string" && p.id.length > 0));
  assert.equal(new Set(data.packages.map(p => p.id)).size, data.packages.length);
  return data.packages.length;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const count = await smoke(process.env.WEB_ORIGIN, process.env.API_ORIGIN || process.env.WEB_ORIGIN);
  console.log("Rumbo storefront, health and catalog OK. Packages:", count);
}
