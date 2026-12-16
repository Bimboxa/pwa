import { nanoid } from "@reduxjs/toolkit";
import { generateKeyBetween } from "fractional-indexing";
import { getScreenRotation, vectorPointToPixel } from "./vectorFrame.js";

// Turns a neutral drawing into layer / point / annotation rows.
// All geometry uses the same immutable frame as the preview and raster.
// `tagLayer(layer, { initiallyHidden })` and `tagAnnotation(object)` return
// the source-specific provenance fields merged into each row.
export default function buildVectorImportRecords({
  drawing,
  frame,
  baseMapId,
  listingId,
  projectId,
  scopeId,
  layersMode,
  hiddenLayers,
  pagePxPerPt = 1,
  metersPerUnit,
  tagLayer = () => ({}),
  tagAnnotation = () => ({}),
}) {
  let previousOrder = null;
  const hiddenLayerIds = [];
  const layers = drawing.layers.map((layer) => {
    const orderIndex = generateKeyBetween(previousOrder, null);
    previousOrder = orderIndex;
    const id = nanoid();
    const initiallyHidden = hiddenLayers.has(layer.name);
    if (initiallyHidden) hiddenLayerIds.push(id);
    return {
      id,
      projectId,
      scopeId,
      ...(layersMode === "GLOBAL" ? {} : { baseMapId }),
      name: layer.name,
      orderIndex,
      ...tagLayer(layer, { initiallyHidden }),
    };
  });
  const layerByName = new Map(layers.map((layer) => [layer.name, layer]));
  const points = [];
  const pointIds = new Map();
  const normalize = (p) => {
    const pixel = vectorPointToPixel(p, frame);
    return { x: pixel.x / frame.width, y: pixel.y / frame.height };
  };
  const pointRefs = (ring) =>
    ring.map((p) => {
      const { x, y } = normalize(p);
      // Exact coincident endpoints share an id only within this import.
      const key = `${x},${y}`;
      if (!pointIds.has(key)) {
        const id = nanoid();
        pointIds.set(key, id);
        points.push({ id, x, y, projectId, listingId, baseMapId });
      }
      return { id: pointIds.get(key) };
    });
  // A stroke width given in drawing units is a real-world width; without
  // one the line is a hairline of constant screen width.
  const stroke = (object) =>
    object.strokeWidth > 0 && metersPerUnit > 0
      ? {
          strokeWidth: object.strokeWidth * metersPerUnit * 100,
          strokeWidthUnit: "CM",
        }
      : { strokeWidth: 1, strokeWidthUnit: "PX" };
  const annotations = drawing.objects.map((object) => {
    const common = {
      id: nanoid(),
      projectId,
      listingId,
      baseMapId,
      layerId: layerByName.get(object.layer).id,
      ...tagAnnotation(object),
    };
    if (object.kind === "TEXT") {
      // FREE_TEXT uses inline normalized label/target points, unlike polygon
      // vertices which belong in db.points. Its sizes are in page points.
      const anchor = normalize(object.center);
      return {
        ...common,
        type: "FREE_TEXT",
        textContent: object.text,
        labelPoint: anchor,
        targetPoint: { ...anchor },
        fontFamily: "Arial",
        fontSize: (object.textHeight * frame.scale) / pagePxPerPt,
        width: (object.textWidth * frame.scale) / pagePxPerPt + 2,
        minWidth: 0,
        rotation: (getScreenRotation(object.rotation, frame) * 180) / Math.PI,
        textAlign: object.textAlign,
        textColor: object.color,
        hasBackground: false,
        hasBorder: false,
        hasPadding: false,
        hasConnector: false,
        pageFormat: "A3",
      };
    }
    const polygon = object.kind === "POLYGON";
    return {
      ...common,
      type: polygon ? "POLYGON" : "POLYLINE",
      points: pointRefs(object.points),
      ...(polygon && {
        cuts: (object.holes ?? []).map((ring) => ({ points: pointRefs(ring) })),
        fillColor: object.fillColor ?? object.color,
        fillType: object.fillType ?? "SOLID",
      }),
      closeLine: object.closed,
      strokeColor: object.strokeColor ?? object.color,
      ...stroke(object),
      strokeType: "SOLID",
      strokeOpacity: object.strokeOpacity ?? 1,
      fillOpacity: polygon ? (object.fillOpacity ?? 1) : 0,
      showLabel: false,
    };
  });
  return { layers, points, annotations, hiddenLayerIds };
}
