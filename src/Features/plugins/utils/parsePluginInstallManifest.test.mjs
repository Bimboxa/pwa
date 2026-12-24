// Run: node src/Features/plugins/utils/parsePluginInstallManifest.test.mjs
import assert from "node:assert/strict";

import parsePluginInstallManifest, {
  PLUGIN_INSTALL_ERRORS,
  getPluginKeyFromId,
  sanitizeInstalledPluginItem,
} from "./parsePluginInstallManifest.js";
import sanitizePluginManifest from "./sanitizePluginManifest.js";

const FILE = {
  id: "echafaudages",
  name: "Échafaudages",
  version: "0.1.0",
  url: "https://example.org/plugin/index.html",
  permissions: ["scope:read", "storage", "admin:everything"],
  surfaces: {
    panel: { url: "../index.html#surface=panel", width: 420 },
    main: { url: "https://evil.example.com/index.html" },
  },
  contributes: { listing: { label: "Échafaudage" } },
};

// keys
assert.equal(getPluginKeyFromId("échafaudages v2"), "ECHAFAUDAGES_V2");
assert.equal(getPluginKeyFromId("a:b"), "A_B");
assert.equal(getPluginKeyFromId("  "), null);
assert.equal(getPluginKeyFromId(12), null);

// errors
assert.equal(
  parsePluginInstallManifest([]).error,
  PLUGIN_INSTALL_ERRORS.NOT_OBJECT
);
assert.equal(
  parsePluginInstallManifest({ name: "x" }).error,
  PLUGIN_INSTALL_ERRORS.NO_ID
);
assert.equal(
  parsePluginInstallManifest({
    id: "big",
    surfaces: { tools: [{ label: "x".repeat(300_000) }] },
  }).error,
  PLUGIN_INSTALL_ERRORS.TOO_LARGE
);

// draft
const { draft } = parsePluginInstallManifest(FILE);
assert.equal(draft.key, "ECHAFAUDAGES");
assert.equal(draft.label, "Échafaudages");
assert.equal(draft.url, "https://example.org/plugin/index.html");
// unknown permissions are dropped
assert.deepEqual(draft.grantedPermissions, ["scope:read", "storage"]);
assert.deepEqual(draft.requestedPermissions, ["scope:read", "storage"]);

// a file without address: the user gives it in the review dialog
const noUrl = parsePluginInstallManifest({ ...FILE, url: "javascript:1" });
assert.equal(noUrl.draft.url, null);
assert.equal(sanitizeInstalledPluginItem(noUrl.draft), null);

// installed item
const item = sanitizeInstalledPluginItem(draft);
assert.equal(item.isInstalled, true);
assert.equal(
  item.manifestUrl,
  "https://example.org/plugin/krto/krto-plugin.json"
);
// a manifest address on another origin is ignored
assert.equal(
  sanitizeInstalledPluginItem({
    ...draft,
    manifestUrl: "https://evil.example.com/krto/krto-plugin.json",
  }).manifestUrl,
  "https://example.org/plugin/krto/krto-plugin.json"
);
// stored items survive a round trip, tampered ones do not
assert.deepEqual(
  sanitizeInstalledPluginItem(JSON.parse(JSON.stringify(item))),
  item
);
assert.equal(sanitizeInstalledPluginItem({ ...item, key: "a:b" }), null);
assert.deepEqual(
  sanitizeInstalledPluginItem({ ...item, grantedPermissions: ["root"] })
    .grantedPermissions,
  []
);

// the stored manifest resolves against the plugin's own address, and a
// surface on another origin is dropped
const manifest = sanitizePluginManifest(item.manifest, {
  manifestUrl: item.manifestUrl,
  origin: new URL(item.url).origin,
});
assert.equal(
  manifest.panel.url,
  "https://example.org/plugin/index.html#surface=panel"
);
assert.equal(manifest.main, null);
assert.equal(manifest.listingLabel, "Échafaudage");

console.log("parsePluginInstallManifest: ok");
