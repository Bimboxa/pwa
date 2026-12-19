const LS_KEY = "threedLightMode";

// Same media query as the phone layout (layout.deviceType === "MOBILE").
const PHONE_QUERY =
  "(pointer: coarse) and (max-width: 599.95px), (pointer: coarse) and (max-height: 599.95px)";

// Light 3D rendering (« Mode allégé »): device preference, on by default on
// a phone.
export function loadLightMode3d() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw === "1") return true;
    if (raw === "0") return false;
    return Boolean(window.matchMedia?.(PHONE_QUERY).matches);
  } catch {
    return false;
  }
}

export function storeLightMode3d(enabled) {
  try {
    localStorage.setItem(LS_KEY, enabled ? "1" : "0");
  } catch {
    // ignore quota / unavailable storage
  }
}
