const cacheName = "op-v1";
self.addEventListener("install", (e) =>
  e.waitUntil(
    caches.open(cacheName).then((c) => c.addAll(["/earth.webp", "/orbit.svg"])),
  ),
);
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (
    u.origin === location.origin &&
    /^\/(audio|assets)\//.test(u.pathname) &&
    !e.request.headers.has("Range")
  )
    e.respondWith(
      caches.open(cacheName).then(async (c) => {
        const r = await c.match(e.request);
        if (r && u.pathname.startsWith("/assets/")) return r;
        try {
          const res = await fetch(e.request);
          if (res.status === 200) await c.put(e.request, res.clone());
          return res;
        } catch (err) {
          if (r) return r;
          throw err;
        }
      }),
    );
});
