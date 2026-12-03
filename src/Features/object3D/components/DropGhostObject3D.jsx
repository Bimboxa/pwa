import { forwardRef, useImperativeHandle, useRef } from "react";
import { createPortal } from "react-dom";

import { Box } from "@mui/material";

const FALLBACK_SIZE_PX = 48;
const MIN_SIZE_PX = 12;

// Placeholder shown under the cursor while a model file is dragged from the
// OS over the 2D editor. The browser hides the file content until the drop,
// so the real footprint is unknown: a dashed square (1 m × 1 m when the base
// map has a scale) + a crosshair mark the landing point.
//
// Fully imperative (no React state per dragover): ref.show({ clientX,
// clientY, sizePx }) / ref.hide(). Rendered in a body portal so no
// transformed ancestor shifts the fixed position.
const DropGhostObject3D = forwardRef(function DropGhostObject3D(_props, ref) {
  // data

  const rootRef = useRef(null);

  // helpers

  useImperativeHandle(ref, () => ({
    show({ clientX, clientY, sizePx }) {
      const el = rootRef.current;
      if (!el) return;
      const size = Number.isFinite(sizePx)
        ? Math.max(MIN_SIZE_PX, sizePx)
        : FALLBACK_SIZE_PX;
      el.style.width = `${size}px`;
      el.style.height = `${size}px`;
      el.style.transform = `translate(${clientX - size / 2}px, ${clientY - size / 2}px)`;
      el.style.display = "block";
    },
    hide() {
      if (rootRef.current) rootRef.current.style.display = "none";
    },
  }));

  // render

  return createPortal(
    <Box
      ref={rootRef}
      sx={{
        display: "none",
        position: "fixed",
        top: 0,
        left: 0,
        zIndex: 2000,
        pointerEvents: "none",
        boxSizing: "border-box",
        border: "2px dashed",
        borderColor: "secondary.main",
        bgcolor: "rgba(255, 255, 255, 0.25)",
        "&::before, &::after": {
          content: '""',
          position: "absolute",
          bgcolor: "secondary.main",
        },
        "&::before": {
          left: "50%",
          top: "calc(50% - 8px)",
          width: "1px",
          height: "16px",
        },
        "&::after": {
          top: "50%",
          left: "calc(50% - 8px)",
          height: "1px",
          width: "16px",
        },
      }}
    />,
    document.body
  );
});

export default DropGhostObject3D;
