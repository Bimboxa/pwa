import { sanitizeInstalledPluginItem } from "../utils/parsePluginInstallManifest";

// Plugins installed from the app (Configuration > Plugins). Device-local on
// purpose: installing a plugin is a TRUST decision (which origin receives
// which permissions), taken by the user of this device — it never travels
// with a scope. localStorage rather than IndexedDB: the list is read
// synchronously when the store is created, so a plugin module restored at
// boot is known from the first render.
const STORAGE_KEY = "bimboxa.installedPlugins.v1";

export function loadInstalledPluginItems() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    if (!Array.isArray(raw)) return [];
    const items = [];
    for (const entry of raw) {
      const item = sanitizeInstalledPluginItem(entry);
      if (item && !items.some((i) => i.key === item.key)) items.push(item);
    }
    return items;
  } catch {
    return [];
  }
}

// False when the browser refused the write (quota, private mode).
export function saveInstalledPluginItems(items) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    return true;
  } catch {
    return false;
  }
}
