// Update in progress, remembered across the reload it triggers:
// { version, attempts }. Lives in sessionStorage so it is scoped to the tab
// that asked for the update and disappears with it.
const PENDING_APP_UPDATE_KEY = "appPendingUpdate";

export function getPendingAppUpdate() {
  try {
    const raw = sessionStorage.getItem(PENDING_APP_UPDATE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setPendingAppUpdate({ version, attempts }) {
  try {
    sessionStorage.setItem(
      PENDING_APP_UPDATE_KEY,
      JSON.stringify({ version, attempts })
    );
  } catch {
    // storage unavailable: the update still runs, only the retry is lost
  }
}

export function clearPendingAppUpdate() {
  try {
    sessionStorage.removeItem(PENDING_APP_UPDATE_KEY);
  } catch {
    // nothing to clear
  }
}
