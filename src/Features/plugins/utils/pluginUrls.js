// Where a plugin's manifest sits when only the address of its page is known:
// next to the page, in its bimboxa/ folder.
export const PLUGIN_MANIFEST_PATH = "bimboxa/bimboxa-plugin.json";

// A usable http(s) address, normalized — or null.
export function normalizePluginUrl(raw) {
  if (typeof raw !== "string" || !raw.trim()) return null;
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.href;
  } catch {
    return null;
  }
}

// Address of the manifest published beside a plugin's page.
export function getDefaultPluginManifestUrl(url) {
  return new URL(PLUGIN_MANIFEST_PATH, url).href;
}
