// Network-only. The launcher must show current releases and never manage child apps.
self.addEventListener('fetch', event => {
  if (event.request.mode === 'navigate' && event.request.url.startsWith(self.registration.scope)) {
    event.respondWith(fetch(event.request));
  }
});
