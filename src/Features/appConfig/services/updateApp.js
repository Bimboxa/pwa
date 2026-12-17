import reloadApp from "./reloadApp";

import {
  setPendingAppUpdate,
  clearPendingAppUpdate,
} from "../utils/pendingAppUpdate";

const POLL_INTERVAL_MS = 500;
const ACTIVATION_TIMEOUT_MS = 90 * 1000;

export const UPDATE_ERROR_OFFLINE = "OFFLINE";
export const UPDATE_ERROR_DOWNLOAD_FAILED = "DOWNLOAD_FAILED";

// Switch the app to the newly deployed version.
//
// The new service worker has to download its whole precache before it can
// serve the new code. Reloading earlier just gets the old version back from
// the old service worker, so we wait for the new one to be activated
// (skipWaiting + clientsClaim make that automatic) and reload only then.
//
// - `version`: the target version, remembered across the reload so the app
//   can tell whether the update actually landed (see useDetectNewVersion).
// - `force`: skip the wait and go straight to the hard reload (used as the
//   second attempt when the first reload still booted the old version).
//
// Throws an Error whose message is one of the UPDATE_ERROR_* codes when the
// update cannot be downloaded. On success the page reloads and the returned
// promise never settles.
export default async function updateApp({ version, force = false } = {}) {
  if (!navigator.onLine) throw new Error(UPDATE_ERROR_OFFLINE);

  setPendingAppUpdate({ version, attempts: force ? 2 : 1 });

  try {
    if (force || !("serviceWorker" in navigator)) return await reloadApp();

    const registration = await navigator.serviceWorker.getRegistration();
    if (!registration) return await reloadApp();

    const previousWorker = registration.active;

    try {
      await registration.update();
    } catch (err) {
      console.warn("[updateApp] service worker update failed", err);
      throw new Error(UPDATE_ERROR_DOWNLOAD_FAILED);
    }

    // No new worker after an update check: the service worker script served
    // by the host is the one already running, so waiting would never end.
    // Let the network serve the page instead.
    const hasCandidate = Boolean(
      registration.installing ||
      registration.waiting ||
      registration.active !== previousWorker
    );
    if (!hasCandidate) return await reloadApp();

    const activated = await waitForNewActiveWorker(
      registration,
      previousWorker
    );
    if (!activated) return await reloadApp(); // timeout

    window.location.reload();
    return await new Promise(() => {});
  } catch (err) {
    clearPendingAppUpdate();
    throw err;
  }
}

// Resolves true once a worker other than `previousWorker` is activated,
// false on timeout. Throws when the install fails (worker went redundant).
function waitForNewActiveWorker(registration, previousWorker) {
  return new Promise((resolve, reject) => {
    const startedAt = Date.now();

    const intervalId = setInterval(() => {
      const { active, installing, waiting } = registration;

      if (active && active !== previousWorker) {
        if (active.state === "activated") {
          clearInterval(intervalId);
          resolve(true);
        }
        return;
      }

      if (!installing && !waiting) {
        clearInterval(intervalId);
        reject(new Error(UPDATE_ERROR_DOWNLOAD_FAILED));
        return;
      }

      if (Date.now() - startedAt > ACTIVATION_TIMEOUT_MS) {
        clearInterval(intervalId);
        resolve(false);
      }
    }, POLL_INTERVAL_MS);
  });
}
