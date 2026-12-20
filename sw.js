// Service worker: guarda la app y los iconos para que abra al instante y sin internet.
// VERSION la rellena tools/construir.py con un hash del contenido: al cambiar la app, se renueva la caché.
const VERSION = "__VERSION__";
const ARCHIVOS = __ARCHIVOS__;

self.addEventListener("install", (ev) => {
  // cache "reload": baja la versión recién publicada, no la que el navegador tenía guardada
  ev.waitUntil(caches.open(VERSION).then((c) => c.addAll(ARCHIVOS.map((u) => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (ev) => {
  ev.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (ev) => {
  if (ev.request.method !== "GET" || ev.request.cache === "no-store") return; // revisar versión: siempre a la red
  // la página: primero la publicada (así se ven las actualizaciones); sin internet, la guardada
  if (ev.request.mode === "navigate") {
    ev.respondWith(fetch(ev.request, { cache: "no-store" }).catch(() => caches.match(ev.request, { ignoreSearch: true }).then((r) => r || caches.match("index.html"))));
    return;
  }
  ev.respondWith(caches.match(ev.request, { ignoreSearch: true }).then((r) => r || fetch(ev.request)));
});
