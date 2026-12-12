// Lunaro Ops service worker — app shell caching ONLY.
//
// Scope, deliberately narrow:
//   - Cache-first for the immutable, content-hashed Next.js build output
//     (/_next/static/*) and the small set of static public assets (icons,
//     manifest, favicon) from PWA Part 1. These never change for a given
//     deployment, so cache-first is safe and makes repeat loads instant.
//   - /api/* is never intercepted. Page navigations always go to the
//     network; only when that network request FAILS (phone offline) does
//     the worker answer with the pre-cached /offline.html page. Pages and
//     API responses are never stored. This app's data (attendance, revenue,
//     reimbursements) must always come from the network. Do not add caching
//     for API routes or HTML documents here, even if it looks like a
//     natural next step. There is no offline queue: nothing is saved offline.

const SHELL_CACHE = "lunaro-shell-v2";
const OFFLINE_PAGE = "/offline.html";

const STATIC_SHELL_PATHS = new Set([
  "/manifest.json",
  "/apple-touch-icon.png",
  "/favicon.ico",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-512-maskable.png",
]);

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.add(new Request(OFFLINE_PAGE, { cache: "reload" })))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((names) =>
      Promise.all(
        names
          .filter((name) => name !== SHELL_CACHE)
          .map((name) => caches.delete(name))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;

  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Never intercept API routes — always hit the network, never cached.
  if (url.pathname.startsWith("/api/")) return;

  // Page loads: straight to the network, never cached. Only if the network
  // request fails outright (no connection) show the offline page.
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req).catch(async () => {
        const offline = await caches.match(OFFLINE_PAGE);
        return offline || Response.error();
      })
    );
    return;
  }

  const isShellAsset =
    url.pathname.startsWith("/_next/static/") ||
    req.destination === "script" ||
    req.destination === "style" ||
    req.destination === "font" ||
    STATIC_SHELL_PATHS.has(url.pathname);

  // Anything else that isn't a known shell asset is left alone — no respondWith, so the browser handles it normally.
  if (!isShellAsset) return;

  event.respondWith(
    caches.open(SHELL_CACHE).then(async (cache) => {
      const cached = await cache.match(req);
      if (cached) return cached;

      const res = await fetch(req);
      if (res.ok) cache.put(req, res.clone());
      return res;
    })
  );
});
