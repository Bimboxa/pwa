import { forwardRef, useImperativeHandle, useRef } from "react";

const DEFAULT_COLOR = "#e6007e";
const STROKE_WIDTH_PX = 2;

/**
 * Trace of the « Dessin libre » drawing tools while it is being drawn: one
 * thin path of fixed screen width.
 *
 * The DOM is written directly (no React render per mouse move).
 *
 * Imperative API — points in the coordinates of the parent group:
 *   update(points)
 *   clear()
 */
const TransientFreehandStrokeLayer = forwardRef(
  ({ color = DEFAULT_COLOR }, ref) => {
    // data

    const pathRef = useRef(null);

    useImperativeHandle(ref, () => ({
      update: (points) => {
        const path = pathRef.current;
        if (!path) return;
        if (!points?.length) {
          path.style.display = "none";
          return;
        }
        const [first, ...others] = points;
        // a single point still draws a dot (round caps)
        const d = [`M ${first.x} ${first.y}`, `L ${first.x} ${first.y}`];
        for (const p of others) d.push(`L ${p.x} ${p.y}`);
        path.setAttribute("d", d.join(" "));
        path.style.display = "";
      },
      clear: () => {
        if (pathRef.current) pathRef.current.style.display = "none";
      },
    }));

    // render

    return (
      <path
        ref={pathRef}
        style={{ display: "none" }}
        pointerEvents="none"
        fill="none"
        stroke={color}
        strokeWidth={STROKE_WIDTH_PX}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    );
  }
);

TransientFreehandStrokeLayer.displayName = "TransientFreehandStrokeLayer";

export default TransientFreehandStrokeLayer;
