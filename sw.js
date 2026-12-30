const CACHE_NAME = "driveone-app-shell-v3";
const APP_SHELL_PATHS = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./config.js",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png"
];
const APP_SHELL_CACHE_URLS = new Map(
  APP_SHELL_PATHS.map((path) => {
    const url = new URL(path, self.registration.scope);
    const cacheUrl = new URL(url);
    cacheUrl.searchParams.set("app-shell", CACHE_NAME);
    return [url.href, cacheUrl.href];
  })
);

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll([...APP_SHELL_CACHE_URLS.values()]))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((cacheNames) => Promise.all(
        cacheNames
          .filter((cacheName) => cacheName.startsWith("driveone-app-shell-") && cacheName !== CACHE_NAME)
          .map((cacheName) => caches.delete(cacheName))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const requestUrl = new URL(request.url);
  if (
    request.method !== "GET" ||
    requestUrl.origin !== self.location.origin ||
    !requestUrl.href.startsWith(self.registration.scope)
  ) {
    return;
  }

  if (request.mode === "navigate") {
    const fallbackUrl = APP_SHELL_CACHE_URLS.get(
      new URL("./index.html", self.registration.scope).href
    );
    event.respondWith(
      fetch(request).catch(() => caches.match(fallbackUrl))
    );
    return;
  }

  const cachedUrl = APP_SHELL_CACHE_URLS.get(requestUrl.href);
  if (cachedUrl) {
    event.respondWith(
      caches.match(cachedUrl).then((cachedResponse) => cachedResponse || fetch(request))
    );
  }
});
