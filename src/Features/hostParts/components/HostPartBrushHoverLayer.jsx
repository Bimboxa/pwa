import { useEffect, useMemo, useRef, useState } from "react";

import { useSelector } from "react-redux";
import { useLiveQuery } from "dexie-react-hooks";

import { resolveDrawingShape } from "Features/annotations/constants/drawingShapeConfig";
import { normalizeEdgeScopeMode } from "Features/meshPaint/constants/edgeScopeModes";
import { isMeshBrushDrawingMode } from "Features/meshPaint/utils/meshBrushTools";
import {
  buildBrushHostModel,
  getBrushLineReachPx,
  getBrushScopeSegments,
  isBrushLineHost,
} from "Features/segmentBrush/utils/brushLineHosts";

import db from "App/db/db";

import {
  BRUSH_TARGET_PART,
  HOST_PART_HOVER_COLOR,
  HOST_PART_KIND_SEGMENT,
  HOST_PART_KIND_ZONE,
  HOST_PART_SEGMENT_PICK_PX,
} from "../constants/hostPartConstants";
import buildHostPartsModel from "../utils/buildHostPartsModel";
import computePolygonZones from "../utils/computePolygonZones";
import getPolygonSegments from "../utils/getPolygonSegments";
import getHostPartScopeSegments from "../utils/getHostPartScopeSegments";
import {
  clearHoveredHostPart,
  setHoveredHostPart,
} from "../utils/hoveredHostPartStore";
import isBrushHostCandidate, {
  getBrushHostTemplateIds,
} from "../utils/isBrushHostCandidate";
import isVisibleFlatPolygon from "../utils/isVisibleFlatPolygon";
import pickHostPart from "../utils/pickHostPart";

// 2D brush armed with the « Partie » target (see ../README.md): finds the
// zone (surface template) or the segment (line template) of a POLYGON under
// the cursor and outlines it in neon green. With a line template, the
// segments of the POLYLINE / STRIP annotations are picked too
// (Features/segmentBrush), and the outline covers every segment the click
// takes under the edge scope (mapEditor.edgeScopeMode). The host is the TOPMOST polygon
// under the cursor — a painted part included (a part can host another one) —
// among the candidates of the armed template (utils/isBrushHostCandidate). Mounted in the annotations group
// of StaticMapContent: its local frame is the pixel frame of the resolved
// annotations.
//
// Pure overlay (no pointer events): the hovered part is published to
// hoveredHostPartStore, read by the click of the brush
// (useHostPartBrushClick).
export default function HostPartBrushHoverLayer({ annotations, meterByPx }) {
  // data

  const enabledDrawingMode = useSelector((s) => s.mapEditor.enabledDrawingMode);
  const targetMode = useSelector((s) => s.mapEditor.templateBrushTargetMode);
  const templateId = useSelector(
    (s) => s.annotations.newAnnotation?.annotationTemplateId
  );
  const active =
    isMeshBrushDrawingMode(enabledDrawingMode) &&
    targetMode === BRUSH_TARGET_PART &&
    Boolean(templateId);

  const template = useLiveQuery(async () => {
    if (!active) return null;
    return (await db.annotationTemplates.get(templateId)) ?? null;
  }, [active, templateId]);
  const templateShape = template ? resolveDrawingShape(template) : null;

  // helpers

  const kind =
    templateShape === "POLYGON"
      ? HOST_PART_KIND_ZONE
      : templateShape === "POLYLINE"
        ? HOST_PART_KIND_SEGMENT
        : null;

  // render

  if (!active || !kind) return null;
  return (
    <TemplateHoverLayer
      annotations={annotations}
      kind={kind}
      template={template}
      meterByPx={meterByPx}
    />
  );
}

const toPath = (ring) =>
  ring.map((p, i) => `${i ? "L" : "M"}${p.x} ${p.y}`).join(" ") + " Z";

function TemplateHoverLayer({ annotations, kind, template, meterByPx }) {
  // data

  const edgeScopeMode = useSelector((s) =>
    normalizeEdgeScopeMode(s.mapEditor.edgeScopeMode)
  );

  // helpers

  const isSegment = kind === HOST_PART_KIND_SEGMENT;

  const templateId = template?.id;
  const hostTemplateIdsKey = getBrushHostTemplateIds(template).join(",");
  // in draw order: the last one is the topmost
  const hosts = useMemo(() => {
    const armed = {
      id: templateId,
      brushHostTemplateIds: hostTemplateIdsKey
        ? hostTemplateIdsKey.split(",")
        : [],
    };
    return (annotations ?? []).filter(
      (annotation) =>
        (isVisibleFlatPolygon(annotation) &&
          // imported vectors of the base map are never hosts: a click on one
          // creates an independent annotation (useBaseMapVectorBrushClick)
          !annotation.isBaseMapAnnotation &&
          isBrushHostCandidate(annotation, armed)) ||
        // line template: the segments of the lines / bands too
        (isSegment && isBrushLineHost(annotation, armed))
    );
  }, [annotations, templateId, hostTemplateIdsKey, isSegment]);

  const getReach = useMemo(
    () => (host) => getBrushLineReachPx(host, meterByPx),
    [meterByPx]
  );

  // render

  return (
    <HostPartHoverLayer
      hosts={hosts}
      kind={kind}
      edgeScopeMode={isSegment ? edgeScopeMode : null}
      buildModel={buildBrushHostModel}
      getScopeSegments={getBrushScopeSegments}
      getReach={getReach}
    />
  );
}

// Hover of the part (kind: zone / segment) under the cursor among `hosts` —
// resolved flat polygons in draw order —, outlined and published to
// hoveredHostPartStore. Shared with the link brush of the business objects
// (BusinessObjectPartLinksLayer2d).
// edgeScopeMode (optional, segments): the edge scope of the click — every
// segment it covers is outlined (getHostPartScopeSegments).
// buildModel (optional): model of a host — the link brush also reads the
// segments of polylines (buildLinkHostModel).
// getScopeSegments (optional): (segments, clickedKey, edgeScopeMode, model)
// → the segments of the scope, when the hosts are not all polygons.
// getReach (optional): host → how far its drawn body reaches from its
// segments (model units), added to the pick tolerance (thick line, band).
// The published part carries `hostType`, the ends of the clicked segment and
// `scopeKeys` (keys of the outlined segments, the clicked one first).
export function HostPartHoverLayer({
  hosts,
  kind,
  edgeScopeMode = null,
  buildModel = buildHostPartsModel,
  getScopeSegments = getHostPartScopeSegments,
  getReach = null,
}) {
  // state

  const groupRef = useRef(null);
  const [hovered, setHovered] = useState(null);
  const hoveredKeyRef = useRef(null);

  // parts of a host, computed once per resolved annotation object
  const partsCache = useMemo(() => new WeakMap(), []);
  const hostsRef = useRef(hosts);
  hostsRef.current = hosts;

  // effects

  useEffect(() => {
    const owner = {};
    let frame = null;
    let lastEvent = null;

    const getParts = (host) => {
      let parts = partsCache.get(host);
      if (!parts) {
        const model = buildModel(host);
        parts = {
          model,
          zones: kind === HOST_PART_KIND_ZONE ? computePolygonZones(model) : [],
          segments:
            kind === HOST_PART_KIND_SEGMENT ? getPolygonSegments(model) : [],
        };
        partsCache.set(host, parts);
      }
      return parts;
    };

    const publish = (next) => {
      const key = next ? `${next.hostId}#${next.partKey}` : null;
      if (key === hoveredKeyRef.current) return;
      hoveredKeyRef.current = key;
      setHovered(next);
      if (next) {
        const { hostId, partKey, valid, hostType, segment } = next;
        setHoveredHostPart(
          {
            hostId,
            kind,
            partKey,
            valid,
            hostType,
            startPointId: segment?.startPointId ?? null,
            endPointId: segment?.endPointId ?? null,
            scopeKeys: segment
              ? (next.scopeSegments?.length
                  ? next.scopeSegments
                  : [segment]
                ).map((s) => s.key)
              : null,
          },
          owner
        );
      } else {
        clearHoveredHostPart(owner);
      }
    };

    const update = () => {
      frame = null;
      const group = groupRef.current;
      const svg = group?.ownerSVGElement;
      const ctm = group?.getScreenCTM?.();
      if (!lastEvent || !svg || !ctm) return publish(null);
      const { clientX, clientY } = lastEvent;
      const rect = svg.getBoundingClientRect();
      if (
        clientX < rect.left ||
        clientX > rect.right ||
        clientY < rect.top ||
        clientY > rect.bottom
      )
        return publish(null);

      const point = new DOMPoint(clientX, clientY).matrixTransform(
        ctm.inverse()
      );
      const scale = Math.hypot(ctm.a, ctm.b) || 1;
      const tolerance = HOST_PART_SEGMENT_PICK_PX / scale;

      let best = null;
      for (const host of hostsRef.current) {
        const { zones, segments } = getParts(host);
        const reach = getReach ? getReach(host) || 0 : 0;
        const hit = pickHostPart({
          kind,
          point,
          zones,
          segments,
          tolerance: tolerance + reach,
        });
        if (!hit) continue;
        // zone: the topmost host under the cursor (the last drawn) wins;
        // segment: the nearest one, the topmost between equal distances
        const score = hit.zone ? 0 : Math.max(0, hit.distance - reach);
        if (!best || score <= best.score + tolerance * 1e-3)
          best = { host, hit, score: Math.min(score, best?.score ?? score) };
      }
      if (!best) return publish(null);
      const { host, hit } = best;
      publish(
        hit.zone
          ? {
              hostId: host.id,
              hostType: host.type,
              partKey: hit.zone.key ?? `invalid:${hit.zone.vertexIds.length}`,
              valid: hit.zone.valid,
              zone: hit.zone,
            }
          : {
              hostId: host.id,
              hostType: host.type,
              partKey: hit.segment.key,
              valid: true,
              segment: hit.segment,
              scopeSegments: edgeScopeMode
                ? getScopeSegments(
                    getParts(host).segments,
                    hit.segment.key,
                    edgeScopeMode,
                    getParts(host).model
                  )
                : null,
            }
      );
      return undefined;
    };

    const onMove = (event) => {
      lastEvent = event;
      if (frame == null) frame = requestAnimationFrame(update);
    };
    window.addEventListener("mousemove", onMove, { passive: true });
    return () => {
      window.removeEventListener("mousemove", onMove);
      if (frame != null) cancelAnimationFrame(frame);
      hoveredKeyRef.current = null;
      clearHoveredHostPart(owner);
    };
  }, [kind, partsCache, edgeScopeMode, buildModel, getScopeSegments, getReach]);

  // render

  return (
    <g ref={groupRef} style={{ pointerEvents: "none" }}>
      {hovered?.zone && (
        <path
          d={[hovered.zone.ring, ...hovered.zone.holes].map(toPath).join(" ")}
          fill={HOST_PART_HOVER_COLOR}
          fillOpacity={0.2}
          fillRule="evenodd"
          stroke={HOST_PART_HOVER_COLOR}
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
        />
      )}
      {hovered?.segment &&
        (hovered.scopeSegments?.length
          ? hovered.scopeSegments
          : [hovered.segment]
        ).map((segment) => (
          <line
            key={segment.key}
            x1={segment.a.x}
            y1={segment.a.y}
            x2={segment.b.x}
            y2={segment.b.y}
            stroke={HOST_PART_HOVER_COLOR}
            strokeWidth={3}
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        ))}
    </g>
  );
}
