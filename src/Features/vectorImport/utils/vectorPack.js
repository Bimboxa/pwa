import { getScreenRotation, vectorPointToPixel } from "./vectorFrame.js";

// The vectors imported with a base map are stored as ONE binary file (the
// « pack »), never as annotation rows: one read loads them all, the editors
// draw them as a few batched shapes and pick them through a spatial index
// (vectorPackIndex.js).
//
// File layout (little endian):
//   u32 magic "KVEC" · u32 version · u32 header byte length
//   header: UTF-8 JSON, padded to a multiple of 4 bytes
//   Float32  coords      (2 × pointCount)  pixels of the pack frame
//   Uint32   ringStart   (ringCount + 1)   first point of each ring
//   Uint32   objectRing  (objectCount + 1) first ring of each object
//   Uint16   objectLayer (objectCount)     index in header.layers
//   Uint16   objectStyle (objectCount)     index in header.styles
//   Uint8    objectFlags (objectCount)     FLAG_POLYGON | FLAG_CLOSED
//
// header: { size: { width, height }, layers: [name], styles: [style],
//           texts: [text], pointCount, ringCount, objectCount }
// style:  { strokeColor, strokeWidth, strokeWidthUnit ("PX" | "CM"),
//           strokeOpacity, fillColor?, fillOpacity?, fillType? }
// text:   { text, x, y, fontSize, width, rotation (deg, clockwise),
//           textAlign, color, layer (index) } — pixels of the pack frame
//
// An object is a line (one ring, open or closed) or a filled surface (first
// ring = contour, the others = holes; rings are implicitly closed).

const MAGIC = 0x4356454b; // "KVEC"
const VERSION = 1;

export const FLAG_POLYGON = 1;
export const FLAG_CLOSED = 2;

const pad4 = (n) => (n + 3) & ~3;

// A stroke width given in drawing units is a real-world width; without one
// the line is a hairline of constant screen width.
function getStyle(object, metersPerUnit) {
  const polygon = object.kind === "POLYGON";
  const hasWidth = object.strokeWidth > 0 && metersPerUnit > 0;
  return {
    strokeColor: object.strokeColor ?? (polygon ? null : object.color),
    strokeWidth: hasWidth ? object.strokeWidth * metersPerUnit * 100 : 1,
    strokeWidthUnit: hasWidth ? "CM" : "PX",
    strokeOpacity: object.strokeOpacity ?? 1,
    ...(polygon && {
      fillColor: object.fillColor ?? object.color,
      fillOpacity: object.fillOpacity ?? 1,
      fillType: object.fillType ?? "SOLID",
    }),
  };
}

// A path that comes back to its first point is stored closed, without the
// repeated point.
function getLineRing(object) {
  const points = object.points;
  const first = points[0];
  const last = points[points.length - 1];
  const returnsToStart =
    points.length > 3 && first.x === last.x && first.y === last.y;
  const ring = returnsToStart ? points.slice(0, -1) : points;
  return {
    ring,
    closed: ring.length >= 3 && Boolean(object.closed || returnsToStart),
  };
}

// Turns a neutral drawing (createVectorDrawingBuilder) into the pack file
// content. `frame` is the drawing-to-image frame shared with the preview and
// the raster; texts are sized in pixels of that frame.
// Returns { buffer, layers } — `layers` describes the source layers for the
// base map provenance ({ name, initiallyHidden, count }).
export function buildVectorPack({
  drawing,
  frame,
  hiddenLayers = new Set(),
  metersPerUnit,
}) {
  const layerNames = drawing.layers.map((layer) => layer.name);
  const layerIndexByName = new Map(layerNames.map((name, i) => [name, i]));
  const getLayerIndex = (name) => {
    if (!layerIndexByName.has(name)) {
      layerIndexByName.set(name, layerNames.length);
      layerNames.push(name);
    }
    return layerIndexByName.get(name);
  };
  const countByLayer = new Map();

  const styles = [];
  const styleIndexByKey = new Map();
  const getStyleIndex = (style) => {
    const key = JSON.stringify(style);
    if (!styleIndexByKey.has(key)) {
      styleIndexByKey.set(key, styles.length);
      styles.push(style);
    }
    return styleIndexByKey.get(key);
  };

  const coords = [];
  const ringStart = [0];
  const objectRing = [0];
  const objectLayer = [];
  const objectStyle = [];
  const objectFlags = [];
  const texts = [];

  const pushRing = (ring) => {
    for (const point of ring) {
      const pixel = vectorPointToPixel(point, frame);
      coords.push(pixel.x, pixel.y);
    }
    ringStart.push(coords.length / 2);
  };

  for (const object of drawing.objects) {
    const layer = getLayerIndex(object.layer);
    countByLayer.set(object.layer, (countByLayer.get(object.layer) ?? 0) + 1);
    if (object.kind === "TEXT") {
      const anchor = vectorPointToPixel(object.center, frame);
      texts.push({
        text: object.text,
        x: anchor.x,
        y: anchor.y,
        fontSize: object.textHeight * frame.scale,
        width: object.textWidth * frame.scale,
        rotation: (getScreenRotation(object.rotation, frame) * 180) / Math.PI,
        textAlign: object.textAlign,
        color: object.color,
        layer,
      });
      continue;
    }
    if (object.kind === "POLYGON") {
      const rings = [object.points, ...(object.holes ?? [])].filter(
        (ring) => ring?.length >= 3
      );
      if (!rings.length) continue;
      rings.forEach(pushRing);
      objectFlags.push(FLAG_POLYGON | FLAG_CLOSED);
    } else {
      if (!(object.points?.length >= 2)) continue;
      const { ring, closed } = getLineRing(object);
      pushRing(ring);
      objectFlags.push(closed ? FLAG_CLOSED : 0);
    }
    objectRing.push(ringStart.length - 1);
    objectLayer.push(layer);
    objectStyle.push(getStyleIndex(getStyle(object, metersPerUnit)));
  }

  const header = {
    size: { width: frame.width, height: frame.height },
    layers: layerNames,
    styles,
    texts,
    pointCount: coords.length / 2,
    ringCount: ringStart.length - 1,
    objectCount: objectFlags.length,
  };
  const headerBytes = new TextEncoder().encode(JSON.stringify(header));
  const headerLength = pad4(headerBytes.length);
  const { pointCount, ringCount, objectCount } = header;
  const byteLength =
    12 +
    headerLength +
    pointCount * 8 +
    (ringCount + 1) * 4 +
    (objectCount + 1) * 4 +
    pad4(objectCount * 2) +
    pad4(objectCount * 2) +
    objectCount;
  const buffer = new ArrayBuffer(byteLength);
  const view = new DataView(buffer);
  view.setUint32(0, MAGIC, true);
  view.setUint32(4, VERSION, true);
  view.setUint32(8, headerLength, true);
  const bytes = new Uint8Array(buffer);
  bytes.set(headerBytes, 12);
  // JSON tolerates trailing spaces: pad with them.
  bytes.fill(0x20, 12 + headerBytes.length, 12 + headerLength);
  let offset = 12 + headerLength;
  new Float32Array(buffer, offset, pointCount * 2).set(coords);
  offset += pointCount * 8;
  new Uint32Array(buffer, offset, ringCount + 1).set(ringStart);
  offset += (ringCount + 1) * 4;
  new Uint32Array(buffer, offset, objectCount + 1).set(objectRing);
  offset += (objectCount + 1) * 4;
  new Uint16Array(buffer, offset, objectCount).set(objectLayer);
  offset += pad4(objectCount * 2);
  new Uint16Array(buffer, offset, objectCount).set(objectStyle);
  offset += pad4(objectCount * 2);
  new Uint8Array(buffer, offset, objectCount).set(objectFlags);

  return {
    buffer,
    layers: layerNames.map((name) => ({
      name,
      initiallyHidden: hiddenLayers.has(name),
      count: countByLayer.get(name) ?? 0,
    })),
  };
}

// Reads a pack file. The typed arrays are views on `buffer` (no copy).
export function decodeVectorPack(buffer) {
  const view = new DataView(buffer);
  if (buffer.byteLength < 12 || view.getUint32(0, true) !== MAGIC)
    throw new Error("Fichier de vecteurs illisible.");
  if (view.getUint32(4, true) !== VERSION)
    throw new Error("Version du fichier de vecteurs inconnue.");
  const headerLength = view.getUint32(8, true);
  const header = JSON.parse(
    new TextDecoder().decode(new Uint8Array(buffer, 12, headerLength))
  );
  const { pointCount, ringCount, objectCount } = header;
  let offset = 12 + headerLength;
  const coords = new Float32Array(buffer, offset, pointCount * 2);
  offset += pointCount * 8;
  const ringStart = new Uint32Array(buffer, offset, ringCount + 1);
  offset += (ringCount + 1) * 4;
  const objectRing = new Uint32Array(buffer, offset, objectCount + 1);
  offset += (objectCount + 1) * 4;
  const objectLayer = new Uint16Array(buffer, offset, objectCount);
  offset += pad4(objectCount * 2);
  const objectStyle = new Uint16Array(buffer, offset, objectCount);
  offset += pad4(objectCount * 2);
  const objectFlags = new Uint8Array(buffer, offset, objectCount);
  return {
    size: header.size,
    layers: header.layers,
    styles: header.styles,
    texts: header.texts ?? [],
    pointCount,
    ringCount,
    objectCount,
    coords,
    ringStart,
    objectRing,
    objectLayer,
    objectStyle,
    objectFlags,
  };
}

export const isPackPolygon = (pack, objectIndex) =>
  Boolean(pack.objectFlags[objectIndex] & FLAG_POLYGON);

export const isPackObjectClosed = (pack, objectIndex) =>
  Boolean(pack.objectFlags[objectIndex] & FLAG_CLOSED);

// Points of a ring: [{ id, x, y }] in pixels of the pack frame. `id` is the
// index of the point in the pack, as a string: stable, unique in the pack.
export function getPackRingPoints(pack, ringIndex) {
  const points = [];
  for (
    let i = pack.ringStart[ringIndex];
    i < pack.ringStart[ringIndex + 1];
    i++
  )
    points.push({
      id: String(i),
      x: pack.coords[2 * i],
      y: pack.coords[2 * i + 1],
    });
  return points;
}

// One object of the pack in the shape the annotation tools read:
// { id, index, type, points, cuts, closeLine, layerName } — pixels of the
// pack frame. `id` names the object inside its base map (`<prefix>:<index>`).
export function getPackObject(pack, objectIndex, idPrefix = "vector") {
  const firstRing = pack.objectRing[objectIndex];
  const lastRing = pack.objectRing[objectIndex + 1];
  const polygon = isPackPolygon(pack, objectIndex);
  const cuts = [];
  for (let ring = firstRing + 1; ring < lastRing; ring++)
    cuts.push({ points: getPackRingPoints(pack, ring) });
  return {
    id: `${idPrefix}:${objectIndex}`,
    index: objectIndex,
    type: polygon ? "POLYGON" : "POLYLINE",
    points: getPackRingPoints(pack, firstRing),
    cuts,
    closeLine: isPackObjectClosed(pack, objectIndex),
    layerName: pack.layers[pack.objectLayer[objectIndex]],
  };
}

// Set of the layer indexes of a pack hidden by `hiddenLayerNames`.
export function getHiddenLayerIndexes(pack, hiddenLayerNames) {
  const hidden = new Set();
  if (!hiddenLayerNames) return hidden;
  const names =
    hiddenLayerNames instanceof Set
      ? hiddenLayerNames
      : new Set(hiddenLayerNames);
  pack.layers.forEach((name, index) => {
    if (names.has(name)) hidden.add(index);
  });
  return hidden;
}
