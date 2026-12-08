import { useEffect, useId, useRef, useState } from "react";

import { useDispatch, useSelector } from "react-redux";

import { setSelectedItem } from "Features/selection/selectionSlice";
import { setScaleFigurePosition } from "../scaleFigureSlice";

import { Tooltip, useTheme } from "@mui/material";

import useScaleFigure from "../hooks/useScaleFigure";
import { setScaleFigureDraftPosition } from "../services/scaleFigureDraftStore";
import { useScaleFigureName } from "../hooks/useScaleFigures";
import getScaleFigurePxOnBaseMap, {
  getScaleFigureWorldFromBaseMapPx,
} from "../utils/getScaleFigurePxOnBaseMap";
import {
  SCALE_FIGURE_SELECTION_ITEM,
  selectIsScaleFigureSelected,
} from "../utils/scaleFigureSelection";

// Screen px.
const AVATAR_RADIUS = 20;
const SELECTED_LIFT = 8; // "lifted" look of the selected avatar
const SELECTED_SCALE = 1.15;
const DRAG_THRESHOLD = 3;

// Head circle used when the outfit declares no `avatar` framing.
const DEFAULT_AVATAR = { cx: 0.5, cy: 0.08, r: 0.09 };

// World-space layer of the 2D editor: the scale figure (« Personnage »
// command) where it stands on a HORIZONTAL base map, as a round avatar framed
// on its head (item.avatar: `cx` fraction of the image width, `cy` / `r`
// fractions of its height) centred on its position. Fixed screen size.
// Nothing on a vertical base map.
// - hover: tooltip with the name of the character;
// - click: selects it (shared selection slice, same item as in the 3D
//   editor) — the avatar lifts;
// - drag, once selected: moves it on the plan (its height above the plan is
//   kept). Self-contained gesture: pointer capture + getScreenCTM, the
//   editor's pan / draw / selection never see it.
export default function LayerScaleFigure2d({ baseMap, basePose }) {
  const dispatch = useDispatch();
  const theme = useTheme();
  const uid = useId().replace(/:/g, "");

  // data

  const { enabled, figure, position } = useScaleFigure();
  const figureName = useScaleFigureName();
  const isSelected = useSelector(selectIsScaleFigureSelected);
  const scopeId = useSelector((s) => s.scopes.selectedScopeId);
  const axesOrigin = useSelector((s) => s.threedEditor.axesSettings?.origin);
  const imageUrl = figure?.imageUrl;

  // state

  const [imageRatio, setImageRatio] = useState(null); // width / height
  // Stored-px position during a drag; null = mirror the slice.
  const [draftPx, setDraftPx] = useState(null);
  const worldRef = useRef(null);
  const dragRef = useRef(null); // { startClient, offset, moved }

  useEffect(() => {
    setImageRatio(null);
    if (!enabled || !imageUrl) return undefined;
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled || !(img.naturalHeight > 0)) return;
      setImageRatio(img.naturalWidth / img.naturalHeight);
    };
    img.src = imageUrl;
    return () => {
      cancelled = true;
    };
  }, [enabled, imageUrl]);

  // helpers

  const worldPosition = position ?? axesOrigin ?? [0, 0, 0];
  const storedPx = enabled
    ? getScaleFigurePxOnBaseMap(worldPosition, baseMap)
    : null;
  const px = storedPx ? (draftPx ?? storedPx) : null;

  // Pointer → stored px, via the CTM of the basePose group (camera included).
  const toLocal = (e) => {
    const ctm = worldRef.current?.getScreenCTM?.();
    if (!ctm) return null;
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(
      ctm.inverse()
    );
    return { x: pt.x, y: pt.y };
  };

  // handlers

  const handlePointerDown = (e) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    if (!isSelected) {
      dispatch(setSelectedItem(SCALE_FIGURE_SELECTION_ITEM));
      return;
    }
    const point = toLocal(e);
    if (!point || !px) return;
    e.preventDefault();
    dragRef.current = {
      startClient: { x: e.clientX, y: e.clientY },
      offset: { x: px.x - point.x, y: px.y - point.y },
      moved: false,
    };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handlePointerMove = (e) => {
    const drag = dragRef.current;
    if (!drag) return;
    e.stopPropagation();
    if (!drag.moved) {
      const dx = e.clientX - drag.startClient.x;
      const dy = e.clientY - drag.startClient.y;
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      drag.moved = true;
    }
    const point = toLocal(e);
    if (!point) return;
    const nextPx = { x: point.x + drag.offset.x, y: point.y + drag.offset.y };
    setDraftPx(nextPx);
    // live mark of the section view popper
    setScaleFigureDraftPosition(
      getScaleFigureWorldFromBaseMapPx(nextPx, baseMap, worldPosition)
    );
  };

  const handlePointerUp = (e) => {
    const drag = dragRef.current;
    if (!drag) return;
    e.stopPropagation();
    dragRef.current = null;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    if (drag.moved && draftPx) {
      const next = getScaleFigureWorldFromBaseMapPx(
        draftPx,
        baseMap,
        worldPosition
      );
      if (next) dispatch(setScaleFigurePosition({ scopeId, position: next }));
    }
    setDraftPx(null);
    setScaleFigureDraftPosition(null);
  };

  const stop = (e) => e.stopPropagation();

  // render

  if (!px || !imageRatio || !(basePose?.k > 0)) return null;

  const avatar = { ...DEFAULT_AVATAR, ...figure?.avatar };
  const r = avatar.r > 0 ? avatar.r : DEFAULT_AVATAR.r;
  // The head circle fills the avatar disc.
  const imageHeight = AVATAR_RADIUS / r;
  const imageWidth = imageHeight * imageRatio;
  const color = theme.palette.secondary.main;
  const isDragging = Boolean(draftPx);
  const lift = isSelected ? SELECTED_LIFT : 0;
  const discScale = isSelected ? SELECTED_SCALE : 1;

  return (
    <g
      ref={worldRef}
      transform={`translate(${basePose.x}, ${basePose.y}) scale(${basePose.k})`}
      style={{ pointerEvents: "none" }}
    >
      <g transform={`translate(${px.x}, ${px.y})`}>
        <Tooltip title={isDragging ? "" : figureName} placement="top" arrow>
          <g
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onMouseDown={stop}
            onClick={stop}
            onDoubleClick={stop}
            style={{
              transform: `scale(calc(1 / (var(--map-zoom, 1) * ${basePose.k})))`,
              pointerEvents: "auto",
              cursor: !isSelected
                ? "pointer"
                : isDragging
                  ? "grabbing"
                  : "grab",
            }}
          >
            <defs>
              <clipPath id={`scale-figure-avatar-${uid}`}>
                <circle cx={0} cy={0} r={AVATAR_RADIUS} />
              </clipPath>
            </defs>
            <g
              style={{
                transform: `translate(0px, ${-lift}px) scale(${discScale})`,
                transition: "transform 0.15s ease-out, filter 0.15s ease-out",
                filter: isSelected
                  ? "drop-shadow(0px 10px 6px rgba(0, 0, 0, 0.4))"
                  : "drop-shadow(0px 1px 2px rgba(0, 0, 0, 0.25))",
              }}
            >
              <circle cx={0} cy={0} r={AVATAR_RADIUS} fill="#fff" />
              <image
                href={imageUrl}
                x={-avatar.cx * imageWidth}
                y={-avatar.cy * imageHeight}
                width={imageWidth}
                height={imageHeight}
                preserveAspectRatio="none"
                clipPath={`url(#scale-figure-avatar-${uid})`}
              />
              <circle
                cx={0}
                cy={0}
                r={AVATAR_RADIUS}
                fill="none"
                stroke="#fff"
                strokeWidth={4}
              />
              <circle
                cx={0}
                cy={0}
                r={AVATAR_RADIUS + 2}
                fill="none"
                stroke={color}
                strokeWidth={isSelected ? 2.5 : 1.5}
              />
            </g>
          </g>
        </Tooltip>
      </g>
    </g>
  );
}
