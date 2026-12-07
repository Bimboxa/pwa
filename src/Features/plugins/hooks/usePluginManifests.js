import { useEffect, useState } from "react";

import { useSelector } from "react-redux";

import sanitizePluginManifest from "../utils/sanitizePluginManifest";
import { getPluginOrigin, selectPluginItems } from "../utils/selectPlugins";

// manifestUrl -> Promise<manifest | null>. One fetch per page load: the
// plugin author publishes a new manifest, the next reload of Krto reads it.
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

  if (!cache.has(manifestUrl)) {
    cache.set(
      manifestUrl,
      fetch(manifestUrl, { credentials: "omit", cache: "no-cache" })
        .then((response) => (response.ok ? response.json() : null))
        .then((raw) =>
          raw ? sanitizePluginManifest(raw, { manifestUrl, origin }) : null
        )
        .catch(() => null)
    );
  }
  return cache.get(manifestUrl);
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
