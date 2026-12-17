import { memo, useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";

import { useSelector } from "react-redux";
import { useLiveQuery } from "dexie-react-hooks";

import {
  HOST_PART_HOVER_COLOR,
  HOST_PART_SEGMENT_PICK_PX,
} from "Features/hostParts/constants/hostPartConstants";
import { normalizeEdgeScopeMode } from "Features/meshPaint/constants/edgeScopeModes";
import {
  getEffectiveMeshBrushPartType,
  isMeshBrushDrawingMode,
  resolveBrushDrawingShape,
} from "Features/meshPaint/utils/meshBrushTools";

import db from "App/db/db";

import useBaseMapVectorPicker from "../hooks/useBaseMapVectorPicker";
import getVectorBrushItems from "../utils/getVectorBrushItems";
import {
  clearHoveredBaseMapVector,
  setHoveredBaseMapVector,
} from "../utils/hoveredBaseMapVectorStore";

const toPath = (points, closed) =>
  points.map((p, i) => `${i ? "L" : "M"}${p.x} ${p.y}`).join(" ") +
  (closed ? " Z" : "");

// 2D brush armed over a base map with imported vectors: outlines what a
// click would create from the vector under the cursor (a segment, a ring,
// every ring or the surface, after the brush options) and publishes that
// vector to hoveredBaseMapVectorStore, read by the click
// (useBaseMapVectorBrushClick). The vectors are not DOM nodes: the vector is
// found through the spatial index of the pack. An annotation under the
// cursor keeps the priority (the brush then targets it).
//
// Mounted in the base map group of StaticMapContent: its local frame is the
// pixel frame of the base map. Pure overlay (no pointer events).
function LayerBaseMapVectorBrushHover({ baseMap }) {
  // data

  const enabledDrawingMode = useSelector((s) => s.mapEditor.enabledDrawingMode);
  const templateId = useSelector(
    (s) => s.annotations.newAnnotation?.annotationTemplateId
  );
  const partMode = useSelector((s) => s.mapEditor.meshBrushPartMode);
  const edgeScopeMode = useSelector((s) => s.mapEditor.edgeScopeMode);
  const active =
    isMeshBrushDrawingMode(enabledDrawingMode) && Boolean(templateId);

  const picker = useBaseMapVectorPicker(baseMap, { enabled: active });
  const template = useLiveQuery(async () => {
    if (!active) return null;
    return (await db.annotationTemplates.get(templateId)) ?? null;
  }, [active, templateId]);

  // helpers

  const partType = template
    ? getEffectiveMeshBrushPartType(
        resolveBrushDrawingShape(template),
        partMode
      )
    : null;
  const scope = normalizeEdgeScopeMode(edgeScopeMode);

  // state

  const groupRef = useRef(null);
  const [items, setItems] = useState(null);
  const hoveredKeyRef = useRef(null);

  // effects

  useEffect(() => {
    if (!picker || !partType) return undefined;
    const owner = {};
    let frame = null;
    let lastEvent = null;

    const publish = (hit, nextItems) => {
      const key = hit
        ? `${hit.vector.id}#${nextItems.map((item) => item.key).join(",")}`
        : null;
      if (hit) setHoveredBaseMapVector(hit, owner);
      else clearHoveredBaseMapVector(owner);
      if (key === hoveredKeyRef.current) return;
      hoveredKeyRef.current = key;
      setItems(hit ? nextItems : null);
    };

    const update = () => {
      frame = null;
      const group = groupRef.current;
      const svg = group?.ownerSVGElement;
      const ctm = group?.getScreenCTM?.();
      if (!lastEvent || !svg || !ctm) return publish(null);
      const { clientX, clientY, target } = lastEvent;
      const rect = svg.getBoundingClientRect();
      if (
        clientX < rect.left ||
        clientX > rect.right ||
        clientY < rect.top ||
        clientY > rect.bottom ||
        // an annotation under the cursor is the target of the brush
        target?.closest?.('[data-node-type="ANNOTATION"]')
      )
        return publish(null);

      const point = new DOMPoint(clientX, clientY).matrixTransform(
        ctm.inverse()
      );
      const scale = Math.hypot(ctm.a, ctm.b) || 1;
      const hit = picker.pick(point, HOST_PART_SEGMENT_PICK_PX / scale, {
        preferSurface: partType === "FACE",
      });
      if (!hit) return publish(null);
      const { items: nextItems } = getVectorBrushItems({
        vector: hit.vector,
        partType,
        edgeScopeMode: scope,
        clicked: hit.clicked,
      });
      return publish(nextItems?.length ? hit : null, nextItems);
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
      clearHoveredBaseMapVector(owner);
      setItems(null);
    };
  }, [picker, partType, scope]);

  // render

  if (!active) return null;
  return (
    <g ref={groupRef} style={{ pointerEvents: "none" }}>
      {items?.map((item) =>
        item.isFace ? (
          <path
            key={item.key}
            d={[item.points, ...item.cuts.map((cut) => cut.points)]
              .map((ring) => toPath(ring, true))
              .join(" ")}
            fill={HOST_PART_HOVER_COLOR}
            fillOpacity={0.2}
            fillRule="evenodd"
            stroke={HOST_PART_HOVER_COLOR}
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
        ) : (
          <path
            key={item.key}
            d={toPath(item.points, item.closeLine)}
            fill="none"
            stroke={HOST_PART_HOVER_COLOR}
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        )
      )}
    </g>
  );
}

LayerBaseMapVectorBrushHover.propTypes = {
  baseMap: PropTypes.object,
};

export default memo(LayerBaseMapVectorBrushHover);
