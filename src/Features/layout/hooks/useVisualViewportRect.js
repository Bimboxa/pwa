import { useEffect, useState } from "react";

function readRect() {
  const viewport = window.visualViewport;
  return viewport
    ? {
        top: Math.round(viewport.offsetTop),
        height: Math.round(viewport.height),
      }
    : null;
}

// Visible part of the window ({ top, height } in px, null when unsupported):
// on a phone the on-screen keyboard covers the bottom of the layout viewport
// without resizing it, so a full-screen panel sized on this rect keeps its
// bottom controls above the keyboard.
export default function useVisualViewportRect(enabled = true) {
  const [rect, setRect] = useState(() => (enabled ? readRect() : null));

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!enabled || !viewport) return;
    const update = () => {
      const next = readRect();
      setRect((prev) =>
        prev && prev.top === next.top && prev.height === next.height
          ? prev
          : next
      );
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
    };
  }, [enabled]);

  return enabled ? rect : null;
}
