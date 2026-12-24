import { useEffect, useState } from "react";

import { useSelector } from "react-redux";

import sanitizePluginManifest from "../utils/sanitizePluginManifest";
import { getPluginOrigin, selectPluginItems } from "../utils/selectPlugins";

// manifestUrl (+ install date) -> Promise<manifest | null>. One fetch per
// page load: the plugin author publishes a new manifest, the next reload of
// Krto reads it.
const cache = new Map();

function loadManifest(plugin) {
  const origin = getPluginOrigin(plugin);
  let manifestUrl = null;
  try {
    manifestUrl = new URL(plugin.manifestUrl).href;
  } catch {
    return Promise.resolve(null);
  }
  // The manifest must sit on the plugin's declared origin.
  if (!origin || new URL(manifestUrl).origin !== origin)
    return Promise.resolve(null);

  // A plugin installed from a manifest file keeps that manifest: it is used
  // when the published one cannot be read (offline, no CORS header). The
  // published one wins, so the author stays free to change his screens.
  const getStored = () =>
    plugin.manifest
      ? sanitizePluginManifest(plugin.manifest, { manifestUrl, origin })
      : null;

  const cacheKey = `${manifestUrl}|${plugin.installedAt ?? ""}`;
  if (!cache.has(cacheKey)) {
    cache.set(
      cacheKey,
      fetch(manifestUrl, { credentials: "omit", cache: "no-cache" })
        .then((response) => (response.ok ? response.json() : null))
        .then((raw) =>
          raw ? sanitizePluginManifest(raw, { manifestUrl, origin }) : null
        )
        .catch(() => null)
        .then((manifest) => manifest ?? getStored())
    );
  }
  return cache.get(cacheKey);
}

// Manifests of the declared plugins, by plugin key. A plugin without
// `manifestUrl` (or whose manifest cannot be read: offline, no CORS header)
// has no entry: it only shows its `url` page, full screen.
export default function usePluginManifests() {
  // data

  const items = useSelector(selectPluginItems);

  // state

  const [manifests, setManifests] = useState({});

  // effects

  useEffect(() => {
    let cancelled = false;
    items
      .filter((item) => item?.key && item.manifestUrl)
      .forEach((item) => {
        loadManifest(item).then((manifest) => {
          if (cancelled || !manifest) return;
          setManifests((prev) =>
            prev[item.key] === manifest
              ? prev
              : { ...prev, [item.key]: manifest }
          );
        });
      });
    return () => {
      cancelled = true;
    };
  }, [items]);

  return manifests;
}
