import { useRef, useState } from "react";

import { useSelector } from "react-redux";

import { Box } from "@mui/material";

const MIN_WIDTH = 280;
const MAX_WIDTH = 1000;
// share of the window the dock may take, so the editor never disappears
const MAX_WINDOW_RATIO = 0.7;
const STORAGE_PREFIX = "krto.leftDrawerWidth.";

const clampWidth = (width) =>
  Math.round(
    Math.min(
      Math.max(width, MIN_WIDTH),
      MAX_WIDTH,
      Math.max(MIN_WIDTH, window.innerWidth * MAX_WINDOW_RATIO)
    )
  );

function loadWidth(resizeKey) {
  if (!resizeKey) return null;
  try {
    const width = Number(localStorage.getItem(STORAGE_PREFIX + resizeKey));
    return Number.isFinite(width) && width > 0 ? width : null;
  } catch {
    return null;
  }
}

function saveWidth(resizeKey, width) {
  try {
    if (width === null) localStorage.removeItem(STORAGE_PREFIX + resizeKey);
    else localStorage.setItem(STORAGE_PREFIX + resizeKey, String(width));
  } catch {
    // private mode / quota: the width just does not persist
  }
}

// Left module dock. Rendered in flow only while pinned open from the top bar
// (ButtonToggleLeftPanelDock); hidden otherwise, and in the compact layout
// (narrow window: editor only). No hover reveal.
//
// `resizeKey` (optional) makes the dock resizable: a grip on its right edge
// is dragged to set the width (double-click: back to `width`), kept per key
// on the device.
//
// `alwaysShown` (optional): the dock is the module itself (a plugin's page),
// so it shows even when the top bar's dock toggle is off.
export default function LeftDrawerPanel({
  children,
  width = 260,
  viewerKey,
  resizeKey = null,
  alwaysShown = false,
}) {
  // data

  const leftPanelDocked = useSelector((s) => s.leftPanel.leftPanelDocked);
  const selectedViewerKey = useSelector((s) => s.viewers.selectedViewerKey);
  const compactLayout = useSelector((s) => s.layout.compactLayout);

  // state

  const [customWidth, setCustomWidth] = useState(() => loadWidth(resizeKey));
  const [isDragging, setIsDragging] = useState(false);
  const dragRef = useRef(null); // { startX, startWidth, width }

  // helpers

  const isActiveViewer = !viewerKey || selectedViewerKey === viewerKey;
  const shownWidth =
    resizeKey && customWidth ? clampWidth(customWidth) : width;

  // handlers — the grip captures the pointer, so the drag keeps coming to it
  // over the panel's content (an iframe would swallow the moves otherwise)

  function handlePointerDown(e) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startWidth: shownWidth,
      width: shownWidth,
    };
    setIsDragging(true);
  }

  function handlePointerMove(e) {
    const drag = dragRef.current;
    if (!drag) return;
    drag.width = clampWidth(drag.startWidth + e.clientX - drag.startX);
    setCustomWidth(drag.width);
  }

  function handlePointerUp(e) {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    setIsDragging(false);
    saveWidth(resizeKey, drag.width);
  }

  function handleReset() {
    setCustomWidth(null);
    saveWidth(resizeKey, null);
  }

  // render

  if ((!leftPanelDocked && !alwaysShown) || !isActiveViewer || compactLayout)
    return null;

  return (
    <Box
      sx={{
        position: "relative",
        width: shownWidth,
        minWidth: shownWidth,
        bgcolor: "background.default",
      }}
    >
      {children}
      {resizeKey && (
        <Box
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onDoubleClick={handleReset}
          sx={{
            position: "absolute",
            top: 0,
            bottom: 0,
            right: -4,
            width: 8,
            zIndex: 10,
            cursor: "col-resize",
            touchAction: "none",
            // thin line on hover / while dragging
            "&::after": {
              content: '""',
              position: "absolute",
              top: 0,
              bottom: 0,
              left: 3,
              width: 2,
              bgcolor: isDragging ? "secondary.main" : "transparent",
              transition: "background-color 120ms",
            },
            "&:hover::after": { bgcolor: "secondary.main" },
          }}
        />
      )}
    </Box>
  );
}
