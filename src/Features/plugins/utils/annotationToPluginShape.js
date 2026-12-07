// Annotation as a plugin sees it. The plugin never deals with the storage
// model (normalized db.points, docs/annotations/POINTS_STORAGE.md): it gets
// the resolved geometry converted to METERS in the base map frame (origin
// top-left of the base map image, x to the right, y down).
//
// `annotation` comes from useAnnotationsV2 (points resolved in pixels,
// `qties` computed with withQties). Without a scale on the base map the
// geometry cannot be expressed in meters: `points` is null, `scaled` false.

import isHostPartAnnotation from "../../hostParts/utils/isHostPartAnnotation.js";

import {
  getLocalFrame,
  getLocalFrameOriginPx,
} from "./annotationLocalFrame.js";

const round = (v) => Math.round(v * 1e4) / 1e4;

function getNumericQties(qties) {
  const out = {};
  for (const [key, value] of Object.entries(qties ?? {})) {
    if (typeof value === "number" && Number.isFinite(value)) out[key] = value;
  }
  return out;
}

function getBbox(points) {
  if (!points?.length) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const { x, y } of points) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return {
    x: round(minX),
    y: round(minY),
    width: round(maxX - minX),
    height: round(maxY - minY),
  };
}

// `pluginKey`: the plugin asking. It sees which of ITS templates an
// annotation belongs to (`pluginTemplateKey`) and the values typed in the
// properties panel for ITS fields (`props`) — never another plugin's.
export default function annotationToPluginShape(
  annotation,
  { baseMap, template, pluginKey } = {}
) {
  const isOwnTemplate = Boolean(pluginKey) && template?.pluginKey === pluginKey;

  const isHosted = isHostPartAnnotation(annotation);

  const meterByPx = baseMap?.meterByPx ?? null;
  const scaled = Number.isFinite(meterByPx) && meterByPx > 0;

  // A POINT annotation holds its position in `point`, not in `points`.
  const source =
    annotation.type === "POINT" && annotation.point
      ? [annotation.point]
      : (annotation.points ?? []);
  const points = scaled
    ? source
        .filter((p) => Number.isFinite(p?.x) && Number.isFinite(p?.y))
        .map((p) => ({ x: round(p.x * meterByPx), y: round(p.y * meterByPx) }))
    : null;

  // Local frame of the object (template declared with `localFrame`): angle
  // in degrees, counter-clockwise as seen on the plan; origin in meters.
  let frame = null;
  if (isOwnTemplate && template.pluginLocalFrame) {
    const imageSize = baseMap?.getImageSize?.() || baseMap?.image?.imageSize;
    const originPx = getLocalFrameOriginPx(annotation, imageSize);
    frame = {
      angle: getLocalFrame(annotation).angle,
      origin:
        scaled && originPx
          ? {
              x: round(originPx.x * meterByPx),
              y: round(originPx.y * meterByPx),
            }
          : null,
    };
  }

  return {
    id: annotation.id,
    type: annotation.type ?? null,
    label: annotation.label ?? null,
    baseMapId: annotation.baseMapId ?? null,
    listingId: annotation.listingId ?? null,
    templateId: annotation.annotationTemplateId ?? null,
    templateLabel: template?.label ?? null,
    pluginTemplateKey: isOwnTemplate ? template.pluginTemplateKey : null,
    props: isOwnTemplate
      ? { ...(annotation.pluginProps?.[pluginKey] ?? {}) }
      : {},
    // Painted with the brush on a part of another annotation (its HOST): the
    // id of that annotation and the kind of part ("ZONE" | "SEGMENT").
    hostId: isHosted ? annotation.autoCreatedFrom : null,
    hostPartKind: isHosted ? (annotation.hostPart.kind ?? null) : null,
    scaled,
    points,
    frame,
    bbox: getBbox(points),
    qties: getNumericQties(annotation.qties),
  };
}
