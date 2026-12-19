import { forwardRef, useImperativeHandle, useRef, useState } from "react";

import theme from "Styles/theme";

// Magnifier shown while a finger aims a point (touch drawing): the finger
// hides the area it points at, the loupe shows it, zoomed, in a corner of the
// viewport. The content is the live map (svg <use> of the camera group and of
// the static overlay), so the snapping helpers and the screen cursor show too.

const LOUPE_SIZE = 132; // px
const LOUPE_MARGIN = 12; // px
const LOUPE_MAGNIFICATION = 2;

const TouchLoupe = forwardRef(function TouchLoupe(
  { cameraGroupId, overlayGroupId },
  ref
) {
  // state

  const [visible, setVisible] = useState(false);
  const containerRef = useRef(null);
  const svgRef = useRef(null);
  // show() may run before the first visible render: replayed on mount
  const pendingRef = useRef(null);

  // helpers

  // Imperative updates: one call per pointer move, no React render.
  const apply = () => {
    const pending = pendingRef.current;
    if (!pending || !containerRef.current || !svgRef.current) return;
    const { x, y, viewportWidth, mapZoom } = pending;
    const span = LOUPE_SIZE / LOUPE_MAGNIFICATION;
    svgRef.current.setAttribute(
      "viewBox",
      `${x - span / 2} ${y - span / 2} ${span} ${span}`
    );
    // the counter-zoomed strokes of the map read --map-zoom
    svgRef.current.style.setProperty("--map-zoom", mapZoom);
    // opposite side of the finger
    const onLeft = x > viewportWidth / 2;
    containerRef.current.style.left = onLeft ? `${LOUPE_MARGIN}px` : "auto";
    containerRef.current.style.right = onLeft ? "auto" : `${LOUPE_MARGIN}px`;
  };

  useImperativeHandle(ref, () => ({
    show: (params) => {
      pendingRef.current = params;
      setVisible(true);
      apply();
    },
    hide: () => {
      pendingRef.current = null;
      setVisible(false);
    },
  }));

  // render

  if (!visible) return null;

  return (
    <div
      ref={(node) => {
        containerRef.current = node;
        apply();
      }}
      style={{
        position: "absolute",
        top: LOUPE_MARGIN,
        width: LOUPE_SIZE,
        height: LOUPE_SIZE,
        borderRadius: "50%",
        overflow: "hidden",
        background: "#fff",
        border: `3px solid ${theme.palette.secondary.main}`,
        boxShadow: "0 6px 20px rgba(0,0,0,.25)",
        pointerEvents: "none",
        zIndex: 10,
      }}
    >
      <svg
        ref={(node) => {
          svgRef.current = node;
          apply();
        }}
        width={LOUPE_SIZE}
        height={LOUPE_SIZE}
        style={{ display: "block" }}
      >
        <use href={`#${cameraGroupId}`} />
        <use href={`#${overlayGroupId}`} />
      </svg>
      {/* aim point */}
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: "50%",
          width: 6,
          height: 6,
          marginLeft: -3,
          marginTop: -3,
          borderRadius: "50%",
          background: theme.palette.secondary.main,
          boxShadow: "0 0 0 2px #fff",
        }}
      />
    </div>
  );
});

export default TouchLoupe;
