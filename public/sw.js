// Replace the worker registered by the old installable version.
self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('stop-app-'))
      .map(key => caches.delete(key)));
    await self.registration.unregister();
  })());
});
