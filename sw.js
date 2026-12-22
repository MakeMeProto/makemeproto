/* MakeMeProto service worker: the site opens fast and still works with no signal (cart is in the browser already).
   Pages: network first, the saved copy when offline. CSS/JS/fonts/photos: saved copy first, refreshed in the background.
   Never touches the backend (orders, payments, prices). */
const V = "mmp-20261223z";
const CORE = ["./", "index.html", "shop.html", "cart.html", "track.html", "wishlist.html", "404.html", "manifest.webmanifest", "assets/app/icon-192.png"];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(V).then((c) => Promise.all(CORE.map((u) => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("mmp-") && k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
const NEVER = /script\.google(usercontent)?\.com|razorpay|googletagmanager|google-analytics|wa\.me|api\.whatsapp/;
const STATIC = /\.(css|js|woff2?|png|jpe?g|webp|svg|gif|ico)(\?|$)|fonts\.(googleapis|gstatic)\.com|lh3\.googleusercontent\.com|cdn\.jsdelivr\.net/;
self.addEventListener("fetch", (e) => {
  const r = e.request;
  if (r.method !== "GET" || NEVER.test(r.url)) return;
  if (r.mode === "navigate") {
    e.respondWith(fetch(r).then((res) => { const cp = res.clone(); if (res.ok) caches.open(V).then((c) => c.put(r, cp)); return res; })
      .catch(() => caches.match(r, { ignoreSearch: true }).then((m) => m || caches.match("404.html"))));
    return;
  }
  if (STATIC.test(r.url)) {
    e.respondWith(caches.open(V).then((c) => c.match(r).then((m) => {
      const net = fetch(r).then((res) => { if (res.ok || res.type === "opaque") c.put(r, res.clone()); return res; }).catch(() => m);
      return m || net;
    })));
  }
});
