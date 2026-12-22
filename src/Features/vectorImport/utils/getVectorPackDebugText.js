import { FLAG_CLOSED, FLAG_POLYGON } from "./vectorPack.js";

// Text dump of the vectors of a base map (its decoded vector pack), meant to
// be pasted in an AI tool to debug a detection: a JSON document holding the
// frame, the source layers, the styles and every object with its rings.
// Pure. The objects of the `hiddenLayers` (Set of layer indexes) are left
// out; coordinates are pixels of the pack frame, rounded to 0.1 px.
//
// Returns { text, objectCount }.

const FORMAT_NOTE =
  "Vectors of a base map. Coordinates are pixels of `frame` (origin top-left, x right, y down); multiply by frame.meterByPx for metres. Each object is a LINE (one ring, open unless `closed`) or a POLYGON (first ring = contour, next rings = holes, implicitly closed). A ring is a flat array [x0, y0, x1, y1, …]. `layer` / `style` are indexes in `layers` / `styles`; `index` is the object index in the stored pack.";

const round = (value) => Math.round(value * 10) / 10;

export default function getVectorPackDebugText({
  pack,
  baseMapName = null,
  meterByPx = null,
  hiddenLayers = null,
}) {
  const { coords, ringStart, objectRing, objectFlags } = pack;
  const countByLayer = pack.layers.map(() => 0);
  const objects = [];
  for (let o = 0; o < pack.objectCount; o++) {
    const layer = pack.objectLayer[o];
    countByLayer[layer]++;
    if (hiddenLayers?.has(layer)) continue;
    const rings = [];
    for (let r = objectRing[o]; r < objectRing[o + 1]; r++) {
      const ring = [];
      for (let i = ringStart[r]; i < ringStart[r + 1]; i++)
        ring.push(round(coords[2 * i]), round(coords[2 * i + 1]));
      rings.push(ring);
    }
    const polygon = Boolean(objectFlags[o] & FLAG_POLYGON);
    objects.push({
      index: o,
      type: polygon ? "POLYGON" : "LINE",
      ...(!polygon && { closed: Boolean(objectFlags[o] & FLAG_CLOSED) }),
      layer,
      style: pack.objectStyle[o],
      rings,
    });
  }
  const data = {
    format: FORMAT_NOTE,
    baseMap: baseMapName,
    frame: {
      width: pack.size.width,
      height: pack.size.height,
      meterByPx: meterByPx > 0 ? meterByPx : null,
    },
    layers: pack.layers.map((name, index) => ({
      index,
      name,
      objectCount: countByLayer[index],
      included: !hiddenLayers?.has(index),
    })),
    styles: pack.styles,
    objectCount: objects.length,
    objects,
    texts: (pack.texts ?? []).filter((text) => !hiddenLayers?.has(text.layer)),
  };
  return { text: JSON.stringify(data), objectCount: objects.length };
}
