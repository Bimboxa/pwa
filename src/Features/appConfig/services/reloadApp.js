// Hard reload: drop every service worker registration, then reload so the
// page is served by the network instead of a stale precache.
//
// The unregistrations MUST be awaited: reloading while they are still pending
// lets the old service worker answer the navigation with its precached
// index.html, i.e. the very version we are trying to leave.
export default async function reloadApp() {
  // Offline, the precache is the only way to boot the app: keep it.
  const canUnregister = "serviceWorker" in navigator && navigator.onLine;

  if (canUnregister) {
    try {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(
        registrations.map((registration) => registration.unregister())
      );
    } catch (err) {
      console.warn("[reloadApp] unregister failed", err);
    }
  }

  window.location.reload();
}
