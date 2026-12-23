import { ANCHOR_NETWORK_NAME_PREFIX } from "../constants/anchorNetworks.js";

// Next free "Réseau <n>" among `names` (renamed networks are ignored).
export default function getNextAnchorNetworkName(names) {
  let max = 0;
  (names ?? []).forEach((name) => {
    if (typeof name !== "string") return;
    if (!name.startsWith(ANCHOR_NETWORK_NAME_PREFIX)) return;
    const rest = name.slice(ANCHOR_NETWORK_NAME_PREFIX.length);
    if (/^\d+$/.test(rest)) max = Math.max(max, Number(rest));
  });
  return `${ANCHOR_NETWORK_NAME_PREFIX}${max + 1}`;
}
