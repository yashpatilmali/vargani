// Registers the service worker that makes the mandal app installable and quick to reopen.
// Called only from the /app chunk, and the worker's scope is /app/, so donor pages never
// install it and never download the app's files.
export function registerServiceWorker(): void {
  if (import.meta.env.DEV || !('serviceWorker' in navigator)) return;
  import('virtual:pwa-register')
    .then(({ registerSW }) => registerSW({ immediate: true }))
    .catch(() => undefined);
}
