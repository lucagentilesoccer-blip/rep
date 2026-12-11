// Offline support. Bump VERSION whenever you change files so phones pick up the update.
const VERSION = "rep-8.5.0";
const FILES = ["./", "index.html", "css/app.css", "js/app.js", "js/store.js", "js/logic.js", "js/plan.js", "js/chart.js", "js/body.js", "fonts/mona.woff2", "js/photos.js", "js/anatomy.js", "js/exercises.js", "js/sync.js", "js/sleep.js", "widget/rep-widget.js", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png"];

self.addEventListener("install", (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
// Network first (so updates show up), cache as the offline fallback.
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((r) => { const copy = r.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match("index.html"))));
});

// Reminders: Rep's server (a Supabase edge function) sends these. Tapping one opens Rep.
self.addEventListener("push", (e) => {
  let d = {}; try { d = e.data.json(); } catch { d = { title: "Rep", body: e.data?.text() || "" }; }
  e.waitUntil(self.registration.showNotification(d.title || "Rep", { body: d.body, tag: d.tag, icon: "icons/icon-192.png", badge: "icons/icon-192.png", data: { url: d.url || "./" } }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || "./", self.registration.scope).href;
  e.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then((ws) => {
    const w = ws.find((c) => "focus" in c);
    return w ? w.focus().then((c) => c.navigate?.(url) ?? c) : clients.openWindow(url);
  }));
});
