// Part of the selected base map trace shown in the 2D editor, as abscissas
// [t0, t1] of the trace (0 = end A, 1 = end B), or null when it is out of
// the screen. Read from the DOM (`data-trace-axis` line of
// LayerBaseMapTraces2d): the camera of the editor moves without any React
// render, so the caller polls this on animation frames.
// `screenScale`: the screen is taken as that much smaller, around its centre
// (0.5 = as if it were half as wide and half as high).
export default function getVisibleTraceRange(
  baseMapId,
  { screenScale = 1 } = {}
) {
  if (!baseMapId || typeof document === "undefined") return null;
  const nodes = document.querySelectorAll(
    `[data-trace-axis="${CSS.escape(String(baseMapId))}"]`
  );
  for (const node of nodes) {
    const rect = node.ownerSVGElement?.getBoundingClientRect?.();
    const ctm = node.getScreenCTM?.();
    if (!rect?.width || !rect?.height || !ctm) continue;
    // several editors may be mounted: only the one on screen counts
    if (node.ownerSVGElement.checkVisibility?.() === false) continue;
    const a = new DOMPoint(
      node.x1.baseVal.value,
      node.y1.baseVal.value
    ).matrixTransform(ctm);
    const b = new DOMPoint(
      node.x2.baseVal.value,
      node.y2.baseVal.value
    ).matrixTransform(ctm);
    return clipSegmentToRect(a, b, scaleRect(rect, screenScale));
  }
  return null;
}

// The rect shrunk / grown around its centre.
function scaleRect(rect, scale) {
  if (scale === 1) return rect;
  const cx = (rect.left + rect.right) / 2;
  const cy = (rect.top + rect.bottom) / 2;
  const hw = (rect.width * scale) / 2;
  const hh = (rect.height * scale) / 2;
  return { left: cx - hw, right: cx + hw, top: cy - hh, bottom: cy + hh };
}

// Liang–Barsky: parameters [t0, t1] of the part of A→B inside the rect.
export function clipSegmentToRect(a, b, rect) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let t0 = 0;
  let t1 = 1;
  const edges = [
    [-dx, a.x - rect.left],
    [dx, rect.right - a.x],
    [-dy, a.y - rect.top],
    [dy, rect.bottom - a.y],
  ];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return null;
      continue;
    }
    const r = q / p;
    if (p < 0) t0 = Math.max(t0, r);
    else t1 = Math.min(t1, r);
  }
  return t1 - t0 > 1e-6 ? { t0, t1 } : null;
}
