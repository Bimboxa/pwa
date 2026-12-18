// Anchor of « Ouverture rectangulaire »: the rectangle of the opening with a
// red dot on the point held by the cursor (its centre or one of its corners).
const RECT = { x: 4, y: 6, width: 16, height: 12 };

const DOT_BY_ANCHOR = {
  CENTER: [RECT.x + RECT.width / 2, RECT.y + RECT.height / 2],
  BOTTOM_LEFT: [RECT.x, RECT.y + RECT.height],
  BOTTOM_RIGHT: [RECT.x + RECT.width, RECT.y + RECT.height],
  TOP_RIGHT: [RECT.x + RECT.width, RECT.y],
  TOP_LEFT: [RECT.x, RECT.y],
};

export default function IconRectOpeningAnchor({ anchor, size = 22 }) {
  // helpers

  const [cx, cy] = DOT_BY_ANCHOR[anchor] ?? DOT_BY_ANCHOR.CENTER;

  // render

  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect
        {...RECT}
        fill="currentColor"
        fillOpacity="0.12"
        stroke="currentColor"
        strokeWidth="1.4"
      />
      <circle cx={cx} cy={cy} r="3" fill="#ff0000" />
    </svg>
  );
}
