import { useMemo, useRef, useState } from "react";

import { useDispatch } from "react-redux";

import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";

import db from "App/db/db";

import {
  getFrameAngleFromPoints,
  getLocalFrame,
  getLocalFrameAxes,
  getLocalFrameOriginPx,
} from "../utils/annotationLocalFrame";

// Screen px.
const AXIS_LENGTH = 64;
const ARROW = 9;
const ORIGIN_RADIUS = 7;
const ROTATE_RADIUS = 6;
const SNAP_STEP_DEG = 15;

const COLOR_X = "#d32f2f";
const COLOR_Y = "#2e7d32";

// One frame: X / Y arrows at a fixed screen size, an origin handle (move)
// and a handle at the tip of the X axis (rotate).
function FrameGizmo({ frame, zoomScale, interactive, onStart }) {
  const axes = getLocalFrameAxes(frame.angle);
  const tip = (axis, length = AXIS_LENGTH) => ({
    x: axis.x * length,
    y: axis.y * length,
  });
  const xTip = tip(axes.x);

  const arrow = (axis, color) => {
    const end = tip(axis);
    const back = tip(axis, AXIS_LENGTH - ARROW);
    const side = { x: -axis.y * (ARROW / 2), y: axis.x * (ARROW / 2) };
    return (
      <g>
        <line
          x1={0}
          y1={0}
          x2={end.x}
          y2={end.y}
          stroke="#fff"
          strokeWidth={5}
          strokeLinecap="round"
        />
        <line
          x1={0}
          y1={0}
          x2={end.x}
          y2={end.y}
          stroke={color}
          strokeWidth={2.5}
          strokeLinecap="round"
        />
        <polygon
          points={`${end.x},${end.y} ${back.x + side.x},${back.y + side.y} ${back.x - side.x},${back.y - side.y}`}
          fill={color}
          stroke="#fff"
          strokeWidth={1}
        />
      </g>
    );
  };

  const label = (axis, text, color) => {
    const at = tip(axis, AXIS_LENGTH + 12);
    return (
      <text
        x={at.x}
        y={at.y}
        fill={color}
        stroke="#fff"
        strokeWidth={3}
        paintOrder="stroke"
        fontSize={13}
        fontWeight={700}
        textAnchor="middle"
        dominantBaseline="central"
        style={{ userSelect: "none" }}
      >
        {text}
      </text>
    );
  };

  const stop = (e) => e.stopPropagation();
  const handleProps = (mode) =>
    interactive
      ? {
          onPointerDown: (e) => onStart(e, mode),
          onMouseDown: stop,
          onClick: stop,
          onDoubleClick: stop,
          style: {
            pointerEvents: "auto",
            cursor: mode === "MOVE" ? "move" : "grab",
          },
        }
      : {};

  return (
    <g transform={`translate(${frame.originPx.x}, ${frame.originPx.y})`}>
      <g style={{ transform: `scale(${zoomScale})` }}>
        {arrow(axes.y, COLOR_Y)}
        {arrow(axes.x, COLOR_X)}
        {label(axes.x, "X", COLOR_X)}
        {label(axes.y, "Y", COLOR_Y)}

        {/* move: the origin */}
        <circle
          cx={0}
          cy={0}
          r={ORIGIN_RADIUS}
          fill="#fff"
          stroke="#37474f"
          strokeWidth={2}
          {...handleProps("MOVE")}
        />
        {/* rotate: the tip of the X axis */}
        {interactive && (
          <circle
            cx={xTip.x}
            cy={xTip.y}
            r={ROTATE_RADIUS}
            fill="#fff"
            stroke={COLOR_X}
            strokeWidth={2}
            {...handleProps("ROTATE")}
          />
        )}
      </g>
    </g>
  );
}

// World-space layer of the 2D editor: the local frames ("repère local") of
// the annotations that show theirs (annotation.localFrame.visible —
// SectionAnnotationLocalFrame). Fixed screen size.
// - drag the origin: moves the frame;
// - drag the handle at the tip of the X axis: turns it (Shift: 15° steps).
// Self-contained gesture (pointer capture + getScreenCTM): the editor's pan /
// draw / selection never see it. The frame is committed on release.
export default function LayerAnnotationLocalFrames2d({
  annotations,
  baseMap,
  basePose,
  interactive = true,
}) {
  const dispatch = useDispatch();

  // state

  const worldRef = useRef(null);
  const dragRef = useRef(null); // { id, mode, offset }
  // { id, originPx, angle } while dragging
  const [draft, setDraft] = useState(null);

  // helpers

  const imageSize = baseMap?.getImageSize?.() || baseMap?.image?.imageSize;

  const frames = useMemo(() => {
    const out = [];
    for (const annotation of annotations ?? []) {
      if (!annotation?.localFrame?.visible) continue;
      if (baseMap?.id && annotation.baseMapId !== baseMap.id) continue;
      const originPx = getLocalFrameOriginPx(annotation, imageSize);
      if (!originPx) continue;
      const stored = getLocalFrame(annotation);
      out.push({ id: annotation.id, originPx, angle: stored.angle, stored });
    }
    return out;
  }, [annotations, baseMap?.id, imageSize]);

  // Pointer → base map px, via the CTM of the basePose group (camera
  // included).
  const toLocal = (e) => {
    const ctm = worldRef.current?.getScreenCTM?.();
    if (!ctm) return null;
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(
      ctm.inverse()
    );
    return { x: pt.x, y: pt.y };
  };

  // handlers

  const handleStart = (frame) => (e, mode) => {
    if (e.button !== 0) return;
    const point = toLocal(e);
    if (!point) return;
    e.stopPropagation();
    e.preventDefault();
    // Captured by the handle: its events keep bubbling to the layer group,
    // which carries the move / up handlers.
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragRef.current = {
      id: frame.id,
      mode,
      target: e.currentTarget,
      stored: frame.stored,
      offset: {
        x: frame.originPx.x - point.x,
        y: frame.originPx.y - point.y,
      },
    };
    setDraft({ id: frame.id, originPx: frame.originPx, angle: frame.angle });
  };

  const handlePointerMove = (e) => {
    const drag = dragRef.current;
    if (!drag) return;
    e.stopPropagation();
    const point = toLocal(e);
    if (!point) return;
    setDraft((current) => {
      if (!current) return current;
      if (drag.mode === "MOVE")
        return {
          ...current,
          originPx: { x: point.x + drag.offset.x, y: point.y + drag.offset.y },
        };
      return {
        ...current,
        angle: getFrameAngleFromPoints(current.originPx, point, {
          step: e.shiftKey ? SNAP_STEP_DEG : 0,
        }),
      };
    });
  };

  const handlePointerUp = async (e) => {
    const drag = dragRef.current;
    if (!drag) return;
    e.stopPropagation();
    dragRef.current = null;
    drag.target?.releasePointerCapture?.(e.pointerId);
    const result = draft;
    if (result && imageSize?.width && imageSize?.height) {
      await db.annotations.update(drag.id, {
        localFrame: {
          ...drag.stored,
          angle: result.angle,
          // normalized, like every stored coordinate of the plan
          origin:
            drag.mode === "MOVE"
              ? {
                  x: result.originPx.x / imageSize.width,
                  y: result.originPx.y / imageSize.height,
                }
              : drag.stored.origin,
        },
      });
      dispatch(triggerAnnotationsUpdate());
    }
    setDraft(null);
  };

  // render

  if (!frames.length || !(basePose?.k > 0)) return null;

  const zoomScale = `calc(1 / (var(--map-zoom, 1) * ${basePose.k}))`;

  return (
    <g
      ref={worldRef}
      transform={`translate(${basePose.x}, ${basePose.y}) scale(${basePose.k})`}
      style={{ pointerEvents: "none" }}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      {frames.map((frame) => {
        const shown =
          draft?.id === frame.id
            ? { ...frame, originPx: draft.originPx, angle: draft.angle }
            : frame;
        return (
          <FrameGizmo
            key={frame.id}
            frame={shown}
            zoomScale={zoomScale}
            interactive={interactive}
            onStart={handleStart(frame)}
          />
        );
      })}
    </g>
  );
}
