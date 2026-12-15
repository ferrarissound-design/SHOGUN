// Scope to the app. Apply headers to navigations and their workers. No response caching.
self.oninstall = () => self.skipWaiting();
self.onactivate = (e) => e.waitUntil(self.clients.claim());
self.onfetch = (e) => {
  if (
    !["document", "worker", "sharedworker"].includes(e.request.destination) ||
    !e.request.url.startsWith(self.registration.scope)
  )
    return;
  e.respondWith(
    fetch(e.request, { cache: "no-store" }).then((r) => {
      if (r.status !== 200) return r;
      const headers = new Headers(r.headers);
      headers.set("Cross-Origin-Opener-Policy", "same-origin");
      headers.set("Cross-Origin-Embedder-Policy", "require-corp");
      return new Response(r.body, {
        status: r.status,
        statusText: r.statusText,
        headers,
      });
    }),
  );
};
