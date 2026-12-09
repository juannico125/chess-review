/* Service worker: hace la app instalable y permite abrirla sin conexión.
 * - Páginas: primero red (siempre la versión nueva), si no hay red usa la copia.
 * - Archivos con hash de Next, motores, piezas, íconos y sonidos: primero caché.
 */
const VERSION = "v1";
const CACHE = `chess-review-${VERSION}`;
const SCOPE = self.registration.scope; // p. ej. https://usuario.github.io/chess-review/

const PRECACHE = ["", "play", "database", "site.webmanifest", "favicon-32x32.png"].map(
  (p) => new URL(p, SCOPE).toString()
);

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .catch(() => undefined)
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("chess-review-") && k !== CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

const isStaticAsset = (url) =>
  /\/_next\/static\//.test(url.pathname) ||
  /\/(engines|piece|icons|sounds)\//.test(url.pathname) ||
  /\.(png|svg|ico|woff2?|mp3|wasm|nnue)$/.test(url.pathname);

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (!url.href.startsWith(SCOPE)) return; // solo nuestro sitio

  // Navegación: red primero, copia si no hay conexión
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(request, copy));
          return res;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE);
          return (
            (await cache.match(request, { ignoreSearch: true })) ||
            (await cache.match(SCOPE)) ||
            Response.error()
          );
        })
    );
    return;
  }

  if (isStaticAsset(url)) {
    event.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const hit = await cache.match(request);
        if (hit) return hit;
        const res = await fetch(request);
        if (res.ok && res.status === 200) cache.put(request, res.clone());
        return res;
      })
    );
  }
});
