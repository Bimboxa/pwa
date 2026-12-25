import { useLayoutEffect, useState } from "react";

const FRAME_COLOR = "#2196f3";

// Selection frame around an SVG <text>: a rounded blue outline hugging the
// text's bounding box. Render it as a SIBLING of the text (same parent group,
// so same coordinate system); it never takes pointer events.
//
// - `textRef`: ref of the <text> element to frame.
// - `watch`: any value that changes when the text's box may change (content,
//   font size, x / y…) — the box is measured again then.
// - `padding`: in the units of the text's group.
// The stroke keeps a constant screen width whatever the zoom.
export default function SelectedTextFrame({ textRef, watch, padding = 3 }) {
  // state

  const [bbox, setBbox] = useState(null);

  // effects

  useLayoutEffect(() => {
    const el = textRef?.current;
    if (!el?.getBBox) return;
    let next = null;
    try {
      const b = el.getBBox();
      if (b.width > 0 && b.height > 0) {
        next = { x: b.x, y: b.y, width: b.width, height: b.height };
      }
    } catch {
      // not rendered (display: none…): no frame
    }
    setBbox((prev) =>
      prev &&
      next &&
      prev.x === next.x &&
      prev.y === next.y &&
      prev.width === next.width &&
      prev.height === next.height
        ? prev
        : next
    );
  }, [textRef, watch]);

  // render

  if (!bbox) return null;

  return (
    <rect
      x={bbox.x - padding}
      y={bbox.y - padding}
      width={bbox.width + 2 * padding}
      height={bbox.height + 2 * padding}
      rx={padding}
      ry={padding}
      fill="none"
      stroke={FRAME_COLOR}
      strokeWidth={1.5}
      pointerEvents="none"
      style={{ vectorEffect: "non-scaling-stroke" }}
    />
  );
}
