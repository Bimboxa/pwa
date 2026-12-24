import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";

import { Box, Typography } from "@mui/material";
import { UnfoldMore } from "@mui/icons-material";

import {
  COMPARE_AXIS_HORIZONTAL,
  COMPARE_CLIP_MAIN_POLYGON_ID,
  COMPARE_CLIP_OTHERS_POLYGON_ID,
  COMPARE_MAIN_GROUP_ATTRIBUTE,
} from "../constants/baseMapsCompareConstants";

const LABEL_SX = {
  position: "absolute",
  color: "white",
  bgcolor: "rgba(0,0,0,0.5)",
  px: 1,
  borderRadius: 1,
  fontSize: "0.75rem",
  pointerEvents: "none",
  maxWidth: "40%",
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
};

// Slider of « Comparer les fonds de plan »: a line dragged across the 2D
// editor, the main base map on one side (left / top), the base maps overlaid
// on it on the other side (right / bottom). Same imperative pattern as
// CompareVersionSlider: dragging and camera moves rewrite the two clip
// polygons of StaticMapContent, no React render.
// The polygons are the screen halves taken back to the user space of the
// clipped group through its screen matrix, so they follow any camera (pan,
// zoom, rotation) and any imperative transform of the base map group.
const CompareBaseMapsSlider = forwardRef(function CompareBaseMapsSlider(
  { axis, mainLabel, othersLabel },
  ref
) {
  const isHorizontal = axis === COMPARE_AXIS_HORIZONTAL;

  // refs

  const containerRef = useRef(null);
  const lineRef = useRef(null);
  const handleRef = useRef(null);
  const sliderPctRef = useRef(50);
  const rafRef = useRef(null);
  const isHorizontalRef = useRef(isHorizontal);
  isHorizontalRef.current = isHorizontal;

  // helpers — imperative core

  function updateSliderVisual() {
    const pct = `${sliderPctRef.current}%`;
    const prop = isHorizontalRef.current ? "top" : "left";
    if (lineRef.current) lineRef.current.style[prop] = pct;
    if (handleRef.current) handleRef.current.style[prop] = pct;
  }

  function writeClipPolygons() {
    const mainPolygon = document.getElementById(COMPARE_CLIP_MAIN_POLYGON_ID);
    const othersPolygon = document.getElementById(
      COMPARE_CLIP_OTHERS_POLYGON_ID
    );
    const group = document.querySelector(`[${COMPARE_MAIN_GROUP_ATTRIBUTE}]`);
    const rect = containerRef.current?.getBoundingClientRect();
    const ctm = group?.getScreenCTM?.();
    if (!mainPolygon || !othersPolygon || !ctm || !rect?.width) return;

    let inverse;
    try {
      inverse = ctm.inverse();
    } catch {
      return;
    }
    const toLocal = (x, y) => {
      const p = new DOMPoint(x, y).matrixTransform(inverse);
      return `${p.x},${p.y}`;
    };
    const polygon = (x0, y0, x1, y1) =>
      [toLocal(x0, y0), toLocal(x1, y0), toLocal(x1, y1), toLocal(x0, y1)].join(
        " "
      );

    const ratio = sliderPctRef.current / 100;
    const { left, top, right, bottom, width, height } = rect;
    if (isHorizontalRef.current) {
      const y = top + ratio * height;
      mainPolygon.setAttribute("points", polygon(left, top, right, y));
      othersPolygon.setAttribute("points", polygon(left, y, right, bottom));
    } else {
      const x = left + ratio * width;
      mainPolygon.setAttribute("points", polygon(left, top, x, bottom));
      othersPolygon.setAttribute("points", polygon(x, top, right, bottom));
    }
  }

  // Now, and once more on the next frame: a camera callback may fire before
  // the camera transform reaches the DOM.
  function updateClip() {
    writeClipPolygons();
    if (rafRef.current) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      writeClipPolygons();
    });
  }

  useImperativeHandle(ref, () => ({ updateClip }), []);

  // effects

  // Every render (axis change, base map change, resize of the editor…).
  useEffect(() => {
    updateSliderVisual();
    updateClip();
  });

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(() => updateClip());
    observer.observe(el);
    return () => {
      observer.disconnect();
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    };
  }, []);

  // handlers

  function handlePointerDown(e) {
    e.preventDefault();
    e.stopPropagation();

    function onMove(event) {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect?.width || !rect?.height) return;
      const point = event.touches ? event.touches[0] : event;
      const ratio = isHorizontalRef.current
        ? (point.clientY - rect.top) / rect.height
        : (point.clientX - rect.left) / rect.width;
      sliderPctRef.current = Math.max(0, Math.min(1, ratio)) * 100;
      updateSliderVisual();
      writeClipPolygons();
    }

    function onUp() {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onUp);
    }

    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    window.addEventListener("touchmove", onMove);
    window.addEventListener("touchend", onUp);
  }

  // render

  return (
    <Box
      ref={containerRef}
      sx={{
        position: "absolute",
        inset: 0,
        pointerEvents: "none",
        zIndex: 10,
        userSelect: "none",
      }}
    >
      <Box
        ref={lineRef}
        sx={{
          position: "absolute",
          bgcolor: "secondary.main",
          pointerEvents: "none",
          zIndex: 11,
          ...(isHorizontal
            ? {
                left: 0,
                right: 0,
                top: "50%",
                height: "2px",
                transform: "translateY(-50%)",
              }
            : {
                top: 0,
                bottom: 0,
                left: "50%",
                width: "2px",
                transform: "translateX(-50%)",
              }),
        }}
      />

      <Box
        ref={handleRef}
        onMouseDown={handlePointerDown}
        onTouchStart={handlePointerDown}
        sx={{
          position: "absolute",
          top: "50%",
          left: "50%",
          transform: "translate(-50%, -50%)",
          width: 36,
          height: 36,
          bgcolor: "white",
          borderRadius: "50%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          boxShadow: "0 2px 8px rgba(0,0,0,0.3)",
          color: "grey.700",
          cursor: isHorizontal ? "row-resize" : "col-resize",
          pointerEvents: "auto",
          zIndex: 12,
          "&:hover": { bgcolor: "grey.100" },
        }}
      >
        <UnfoldMore
          fontSize="small"
          sx={{ transform: isHorizontal ? "none" : "rotate(90deg)" }}
        />
      </Box>

      {mainLabel && (
        <Typography sx={{ ...LABEL_SX, top: 10, left: 10 }}>
          {mainLabel}
        </Typography>
      )}
      {othersLabel && (
        <Typography
          sx={{
            ...LABEL_SX,
            ...(isHorizontal
              ? { bottom: 10, left: 10 }
              : { top: 10, right: 10 }),
          }}
        >
          {othersLabel}
        </Typography>
      )}
    </Box>
  );
});

export default CompareBaseMapsSlider;
