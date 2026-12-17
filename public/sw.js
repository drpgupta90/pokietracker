// Pokie Tracker service worker
// Bump CACHE when you change the app so phones pick up the new version.

const CACHE = "pokie-v65";
const SHELL = [
  "/", "/index.html", "/manifest.webmanifest", "/growth.js", "/ig-postnatal.js", "/feed-target.js", "/milestones.js", "/vaccines.js", "/motion.js",
  "/icon-192.png", "/icon-512.png", "/apple-touch-icon.png"
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;

  // Never intercept non-GET (Firestore writes, Auth, the realtime channel are POST).
  if (req.method !== "GET") return;

  const url = new URL(req.url);

  // Opening the app: serve the cached page instantly and refresh it in the
  // background (the next open gets any new deploy). Only the app's own page —
  // never Firebase's sign-in handler under /__/.
  if (req.mode === "navigate" && url.origin === location.origin &&
      (url.pathname === "/" || url.pathname === "/index.html")) {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match("/index.html");
      const fresh = fetch("/index.html", { cache: "no-cache" })
        .then((res) => { if (res && res.ok) cache.put("/index.html", res.clone()); return res; })
        .catch(() => null);
      if (cached) { e.waitUntil(fresh); return cached; }
      return (await fresh) || Response.error();
    })());
    return;
  }
  if (req.mode === "navigate") return; // anything else (e.g. /__/auth/handler) goes to the network
  if (url.origin === location.origin && url.pathname.startsWith("/__/")) return; // Firebase sign-in helpers: never cache

  // Cache-first for our own files + the fonts and Firebase SDK from Google's CDNs.
  // Firestore/Auth hosts (firestore.googleapis.com, identitytoolkit.googleapis.com)
  // are deliberately NOT in this list, so live sync is never cached or broken.
  const cacheable =
    url.origin === location.origin ||
    url.hostname === "www.gstatic.com" ||
    url.hostname === "fonts.googleapis.com" ||
    url.hostname === "fonts.gstatic.com" ||
    url.hostname === "cdnjs.cloudflare.com";   // jsPDF for the PDF reports, kept for offline use

  if (!cacheable) return;

  e.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      }).catch(() => hit);
    })
  );
});
