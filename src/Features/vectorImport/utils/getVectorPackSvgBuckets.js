import { FLAG_CLOSED, FLAG_POLYGON } from "./vectorPack.js";

// Batched drawing of a vector pack in an SVG editor: every object sharing a
// layer, a style and a tile of the frame goes into ONE path. A pack of tens
// of thousands of vectors is then a few hundred nodes, and the tiles let the
// browser skip what is off screen.
//
// Returns [{ key, layer, style, polygon, d }] in draw order of the first
// object of each bucket. Filled surfaces are wound contour one way, holes
// the other: draw them with fill-rule "nonzero", so two overlapping surfaces
// of a bucket add up instead of cancelling each other.

const round = (value) => Math.round(value * 100) / 100;

function getTilesPerSide(pointCount) {
  if (pointCount > 200000) return 12;
  if (pointCount > 50000) return 8;
  if (pointCount > 10000) return 4;
  return 1;
}

function getSignedArea(coords, start, end) {
  let area = 0;
  for (let i = start, j = end - 1; i < end; j = i++)
    area +=
      coords[2 * j] * coords[2 * i + 1] - coords[2 * i] * coords[2 * j + 1];
  return area;
}

export default function getVectorPackSvgBuckets(pack) {
  const { coords, ringStart, objectRing, objectFlags } = pack;
  const tiles = getTilesPerSide(pack.pointCount);
  const tileWidth = Math.max(1, pack.size.width) / tiles;
  const tileHeight = Math.max(1, pack.size.height) / tiles;
  const clampTile = (t) => (t < 0 ? 0 : t >= tiles ? tiles - 1 : t);

  const buckets = new Map();
  for (let o = 0; o < pack.objectCount; o++) {
    const first = ringStart[objectRing[o]];
    const tile =
      clampTile(Math.floor(coords[2 * first + 1] / tileHeight)) * tiles +
      clampTile(Math.floor(coords[2 * first] / tileWidth));
    const layer = pack.objectLayer[o];
    const style = pack.objectStyle[o];
    const polygon = Boolean(objectFlags[o] & FLAG_POLYGON);
    const key = `${layer}:${style}:${tile}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { key, layer, style: pack.styles[style], polygon, parts: [] };
      buckets.set(key, bucket);
    }
    const closed = Boolean(objectFlags[o] & FLAG_CLOSED);
    for (let r = objectRing[o]; r < objectRing[o + 1]; r++) {
      const start = ringStart[r],
        end = ringStart[r + 1];
      // contour wound one way, holes the other
      const reverse =
        polygon && getSignedArea(coords, start, end) > 0 === r > objectRing[o];
      let d = "";
      for (let k = 0; k < end - start; k++) {
        const i = reverse ? end - 1 - k : start + k;
        d += `${k ? "L" : "M"}${round(coords[2 * i])} ${round(coords[2 * i + 1])}`;
      }
      bucket.parts.push(closed ? d + "Z" : d);
    }
  }
  return [...buckets.values()].map(({ parts, ...bucket }) => ({
    ...bucket,
    d: parts.join(""),
  }));
}
