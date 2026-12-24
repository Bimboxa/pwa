// A plugin installed from the app (Configuration > Plugins) comes from ONE
// file: the plugin's own manifest (krto/krto-plugin.json, see
// sanitizePluginManifest) completed with what the org appConfig otherwise
// declares — where the plugin is served and what it asks for:
//
//   {
//     "id": "my-plugin",                       // -> plugin key MY_PLUGIN
//     "name": "Mon plugin",                    // module label
//     "shortName": "Plugin",                   // optional, left band
//     "iconKey": "engineering",                // optional, moduleIconsMap.js
//     "url": "https://.../index.html",         // the plugin's entry page
//     "manifestUrl": "https://.../krto/krto-plugin.json",   // optional
//     "permissions": ["scope:read", "annotations:read", "storage"],
//     "version": "1.0.0",
//     "surfaces": { ... },                     // relative to manifestUrl
//     "contributes": { ... }
//   }
//
// The file is a REQUEST: the user reviews the address and the permissions
// before the plugin is installed (DialogInstallPlugin). Nothing here trusts
// the file — every value is reduced to plain, bounded data.

import { PLUGIN_PERMISSION_KEYS } from "../constants/pluginPermissions.js";

import {
  getDefaultPluginManifestUrl,
  normalizePluginUrl,
} from "./pluginUrls.js";

export const PLUGIN_INSTALL_ERRORS = {
  NOT_OBJECT: "NOT_OBJECT",
  NO_ID: "NO_ID",
  TOO_LARGE: "TOO_LARGE",
};

export const DEFAULT_PLUGIN_ICON_KEY = "engineering";

const KEY_PATTERN = /^[A-Z0-9_-]{1,40}$/;
const MAX_MANIFEST_CHARS = 200_000;

const text = (value, max) =>
  typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null;

const isPlainObject = (value) =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

// "échafaudages-v2" -> "ECHAFAUDAGES-V2". The key ends up in module keys
// ("PLUGIN:<key>") and tool keys ("PLUGIN_TOOL:<key>:<tool>"): no ":".
export function getPluginKeyFromId(id) {
  if (typeof id !== "string") return null;
  const key = id
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
  return KEY_PATTERN.test(key) ? key : null;
}

function knownPermissions(list) {
  const values = Array.isArray(list) ? list : [];
  return PLUGIN_PERMISSION_KEYS.filter((key) => values.includes(key));
}

// The part of the file kept as the plugin's manifest, used when the one
// published beside the plugin's page cannot be read.
function pickManifest(raw) {
  if (!isPlainObject(raw)) return null;
  const manifest = {};
  if (typeof raw.version === "string") manifest.version = raw.version;
  if (isPlainObject(raw.surfaces)) manifest.surfaces = raw.surfaces;
  if (isPlainObject(raw.contributes)) manifest.contributes = raw.contributes;
  if (!manifest.surfaces && !manifest.contributes) return null;
  // plain JSON only, detached from the parsed file
  return JSON.parse(JSON.stringify(manifest));
}

// An installed plugin as the app keeps it — same shape as an item of the
// org appConfig (features.plugins.items) plus `isInstalled`, the stored
// `manifest` and the permissions the file asked for. Null when unusable.
// Applied to the reviewed draft at install time AND to every stored item
// when it is read back.
export function sanitizeInstalledPluginItem(raw) {
  if (!isPlainObject(raw)) return null;
  const key = typeof raw.key === "string" ? raw.key : "";
  const url = normalizePluginUrl(raw.url);
  if (!KEY_PATTERN.test(key) || !url) return null;

  // The manifest must sit on the origin of the plugin's page.
  const origin = new URL(url).origin;
  const declaredManifestUrl = normalizePluginUrl(raw.manifestUrl);
  const manifestUrl =
    declaredManifestUrl && new URL(declaredManifestUrl).origin === origin
      ? declaredManifestUrl
      : getDefaultPluginManifestUrl(url);

  const label = text(raw.label, 80) ?? key;
  return {
    key,
    label,
    shortLabel: text(raw.shortLabel, 30) ?? label,
    iconKey: text(raw.iconKey, 40) ?? DEFAULT_PLUGIN_ICON_KEY,
    url,
    manifestUrl,
    grantedPermissions: knownPermissions(raw.grantedPermissions),
    requestedPermissions: knownPermissions(raw.requestedPermissions),
    version: text(raw.version, 20),
    manifest: pickManifest(raw.manifest),
    installedAt: text(raw.installedAt, 40),
    isInstalled: true,
  };
}

// Reads a manifest file (already JSON-parsed). Returns { draft } — the
// values proposed to the user, `url` null when the file gives no usable
// address — or { error } (PLUGIN_INSTALL_ERRORS).
export default function parsePluginInstallManifest(raw) {
  if (!isPlainObject(raw)) return { error: PLUGIN_INSTALL_ERRORS.NOT_OBJECT };

  const key = getPluginKeyFromId(raw.key ?? raw.id);
  if (!key) return { error: PLUGIN_INSTALL_ERRORS.NO_ID };

  let manifest = null;
  try {
    manifest = pickManifest(raw);
  } catch {
    manifest = null;
  }
  if (manifest && JSON.stringify(manifest).length > MAX_MANIFEST_CHARS)
    return { error: PLUGIN_INSTALL_ERRORS.TOO_LARGE };

  const requestedPermissions = knownPermissions(
    raw.permissions ?? raw.grantedPermissions
  );
  const label = text(raw.label ?? raw.name, 80) ?? key;

  return {
    draft: {
      key,
      label,
      shortLabel: text(raw.shortLabel ?? raw.shortName, 30) ?? label,
      iconKey: text(raw.iconKey, 40) ?? DEFAULT_PLUGIN_ICON_KEY,
      url: normalizePluginUrl(raw.url),
      manifestUrl: normalizePluginUrl(raw.manifestUrl),
      grantedPermissions: requestedPermissions,
      requestedPermissions,
      version: text(raw.version, 20),
      manifest,
    },
  };
}
