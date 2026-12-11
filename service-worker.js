const CACHE_NAME = "lavoro-maschera-v4";

const FILES_TO_CACHE = [
  "./",
  "./index.html",
  "./gestione-stampi.html",
  "./programmazione.html",

  "./css/styles.css",
  "./css/gestione-stampi.css",
  "./css/programmazione.css",

  "./js/config.js",
  "./js/compatibility.js",
  "./js/app.js",
  "./js/gestione-stampi.js",
  "./js/programmazione.js",

  "./data/presse.json",
  "./manifest.json"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(FILES_TO_CACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(key => key !== CACHE_NAME)
          .map(key => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);

  // I dati JSON vengono sempre letti dalla rete.
  if (
    url.pathname.endsWith("/presse.json") ||
    url.pathname.endsWith("/stampi.json") ||
    url.hostname === "api.jsonbin.io"
  ) {
    event.respondWith(fetch(event.request));
    return;
  }

  if (event.request.method !== "GET") return;

  event.respondWith(
    caches.match(event.request).then(cached => {
      if (cached) return cached;

      return fetch(event.request).then(response => {
        if (response.ok && url.origin === self.location.origin) {
          const copy = response.clone();

          caches.open(CACHE_NAME).then(cache => {
            cache.put(event.request, copy);
          });
        }

        return response;
      });
    })
  );
});