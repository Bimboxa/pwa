import { useEffect } from "react";

import { useDispatch } from "react-redux";

import { setShowCreateBaseMapSection } from "Features/mapEditor/mapEditorSlice";

import { setPendingBaseMapDropFiles } from "Features/mapEditor/services/pendingBaseMapDropFiles";

const isFileDrag = (dataTransfer) =>
  Array.from(dataTransfer?.types ?? []).includes("Files");

// Files dropped from the OS on the 3D editor while the scope has NO base map
// (`enabled`): nothing can be drawn or placed yet, so every file drop — plan
// image, PDF, DXF, 3D scene — opens the "create a base map" section, which
// takes the files and opens the creation dialog of their format
// (pendingBaseMapDropFiles → SectionCreateBaseMapFullscreen).
// Capture-phase listeners, so they win over the model-file drop of
// useObject3DFileDropHandlers (which needs a base map to land on).
export default function useBaseMapFileDropHandlers(containerRef, enabled) {
  const dispatch = useDispatch();

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !enabled) return;

    const onDragOver = (e) => {
      if (!isFileDrag(e.dataTransfer)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      e.dataTransfer.dropEffect = "copy";
    };

    const onDrop = (e) => {
      if (!isFileDrag(e.dataTransfer)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const files = Array.from(e.dataTransfer.files ?? []);
      if (files.length === 0) return;
      setPendingBaseMapDropFiles(files);
      dispatch(setShowCreateBaseMapSection(true));
    };

    container.addEventListener("dragover", onDragOver, true);
    container.addEventListener("drop", onDrop, true);
    return () => {
      container.removeEventListener("dragover", onDragOver, true);
      container.removeEventListener("drop", onDrop, true);
    };
  }, [containerRef, enabled, dispatch]);
}
