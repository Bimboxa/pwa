import { PLUGIN_MAIN_LISTING_KEY } from "./sanitizePluginTemplatesSpec.js";

// Key of a plugin's listing row among that plugin's listings. Rows created
// before a plugin could declare several listings carry no key: they are its
// main listing.
export default function getPluginListingKey(listing) {
  return listing?.pluginListingKey ?? PLUGIN_MAIN_LISTING_KEY;
}
