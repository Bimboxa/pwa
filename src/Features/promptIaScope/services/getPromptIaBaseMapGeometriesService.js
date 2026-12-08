import baseMapNormalizedToWorld from "Features/baseMaps/js/baseMapNormalizedToWorld";
import getBaseMapTransform from "Features/baseMaps/js/getBaseMapTransform";
import canTraceBaseMapIn2d from "Features/baseMapTraces/utils/canTraceBaseMapIn2d";
import getBaseMapTrace from "Features/baseMapTraces/utils/getBaseMapTrace";
import { clipSegmentToRect } from "Features/baseMapTraces/utils/getVisibleTraceRange";
import getOffsetZonesForPromptService from "Features/offsetZones/services/getOffsetZonesForPromptService";

const round5 = (value) => Math.round(value * 1e5) / 1e5;
const round3 = (value) => Math.round(value * 1e3) / 1e3;

const getSize = (baseMap) =>
  baseMap?.getImageSize?.() ?? baseMap?.image?.imageSize ?? null;

const getAltitude = (baseMap, y) => {
  const altitude = baseMapNormalizedToWorld({ x: 0.5, y }, baseMap)?.y;
  return Number.isFinite(altitude) ? round3(altitude) : null;
};

/**
 * How the base maps of a Krto sit in space, as an external model reads it
 * (Prompt IA of an existing Krto):
 * - a plan view: the altitude of its plane;
 * - an elevation / section (VERTICAL): the altitudes of the top and bottom
 *   rows of its image, and its TRACE on every plan view whose image it
 *   crosses — `a` / `b`: where the left / right edges of the elevation land
 *   on the plan, `offsetPerMeter`: the plan displacement of 1 m along the
 *   normal of the elevation (positive direction of an offset zone), all
 *   NORMALIZED in [0, 1] on the image of the plan;
 * - any base map: its offset zones (parts of the image shifted along its
 *   normal, see getOffsetZonesForPromptService).
 *
 * @param {Object} params
 * @param {Array<Object>} params.baseMaps - BaseMap instances
 * @returns {Promise<Object<string, {orientation: string, altitude?: number,
 *   altitudeTop?: number, altitudeBottom?: number, traces?: Object[],
 *   offsetZones?: Object[]}>>} by base map id
 */
export default async function getPromptIaBaseMapGeometriesService({
  baseMaps,
}) {
  const list = (baseMaps ?? []).filter((baseMap) => !baseMap.isPhoto);
  const isVertical = (baseMap) =>
    getBaseMapTransform(baseMap).orientation === "VERTICAL";
  const plans = list.filter((baseMap) => !isVertical(baseMap));

  const result = {};
  for (const baseMap of list) {
    const vertical = isVertical(baseMap);
    const geometry = { orientation: vertical ? "VERTICAL" : "HORIZONTAL" };
    if (!vertical) {
      geometry.altitude = getAltitude(baseMap, 0.5);
    } else {
      geometry.altitudeTop = getAltitude(baseMap, 0);
      geometry.altitudeBottom = getAltitude(baseMap, 1);
      const traces = [];
      plans.forEach((plan) => {
        const size = getSize(plan);
        if (!size?.width || !size?.height) return;
        if (!canTraceBaseMapIn2d(baseMap, plan)) return;
        const trace = getBaseMapTrace({ source: baseMap, host: plan });
        if (!trace) return;
        // only the plans the elevation actually crosses
        const crossing = clipSegmentToRect(trace.a, trace.b, {
          left: 0,
          top: 0,
          right: size.width,
          bottom: size.height,
        });
        if (!crossing) return;
        const normalize = (p) => ({
          x: round5(p.x / size.width),
          y: round5(p.y / size.height),
        });
        traces.push({
          baseMapId: plan.id,
          a: normalize(trace.a),
          b: normalize(trace.b),
          offsetPerMeter: normalize(trace.normalPxPerM),
        });
      });
      if (traces.length) geometry.traces = traces;
    }
    try {
      const offsetZones = await getOffsetZonesForPromptService({
        baseMapId: baseMap.id,
      });
      if (offsetZones.length) geometry.offsetZones = offsetZones;
    } catch (e) {
      console.warn("[promptIaScope] offset zones lookup failed", e);
    }
    result[baseMap.id] = geometry;
  }
  return result;
}
