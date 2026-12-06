/* Kortfoto: tjänstearbete för offline-läge */
const SHELL = "kf-shell-v1", DATA = "kf-data", IMG = "kf-img";
const PRE = ["./", "index.html", "manifest.webmanifest", "icon-192.png", "icon-512.png"];
const EXTRA = ["https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js"];

self.addEventListener("install", e => {
  self.skipWaiting();
  e.waitUntil((async () => {
    const c = await caches.open(SHELL);
    await Promise.all(PRE.map(u => c.add(new Request(u, {cache: "reload"})).catch(() => {})));
    await Promise.all(EXTRA.map(async u => { try { await c.put(u, await fetch(new Request(u, {mode: "no-cors"}))); } catch (err) {} }));
  })());
});
self.addEventListener("activate", e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (![SHELL, DATA, IMG].includes(k)) await caches.delete(k);
  await self.clients.claim();
})()));

// Bilder: sparade först. Hämtas med CORS, så att bara riktiga svar sparas (inte felsvar).
async function imageFirst(req) {
  const hit = await caches.match(req.url);
  if (hit) return hit;
  try {
    const res = await fetch(new Request(req.url, {mode: "cors", credentials: "omit"}));
    if (res.ok) (await caches.open(IMG)).put(req.url, res.clone()).catch(() => {});
    return res;
  } catch (err) { return fetch(req); }
}
// Allt annat: nätet först (så att priser och appen är aktuella), annars det sparade.
async function networkFirst(req) {
  const cache = await caches.open(DATA);
  const net = fetch(req).then(res => { if (res.ok || res.type === "opaque") cache.put(req, res.clone()).catch(() => {}); return res; });
  net.catch(() => {});
  try { return await Promise.race([net, new Promise((_, no) => setTimeout(() => no(new Error("timeout")), 5000))]); }
  catch (err) {
    const nav = req.mode === "navigate";
    const hit = (await caches.match(req, {ignoreSearch: nav})) || (nav ? await caches.match("index.html", {ignoreSearch: true}) : null);
    return hit || net;
  }
}
self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || !/^https?:$/.test(url.protocol) || req.headers.has("range")) return;
  if (req.destination === "image" || /\.(webp|png|jpe?g|gif|svg)$/i.test(url.pathname)) e.respondWith(imageFirst(req));
  else e.respondWith(networkFirst(req));
});
