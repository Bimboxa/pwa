import { useMemo, useRef } from "react";
import { useDispatch, useStore } from "react-redux";

import useToggleAnnotationStripType from "Features/annotations/hooks/useToggleAnnotationStripType";
import useUpdateAnnotation from "Features/annotations/hooks/useUpdateAnnotation";

import { getActiveThreedEditor } from "Features/threedEditor/services/threedEditorRegistry";

// `deps` handed to every command `run` — one stable object for the toolbar
// (buttons, group / right-click menus, hotkey listener). The hook-backed
// writers (`updateAnnotation`, `toggleStripType`) are exposed as stable
// wrappers over the latest hook result, so a command fired from its hotkey
// (outside React) writes exactly like its button.
export default function useCommandsDeps() {
  const dispatch = useDispatch();
  const store = useStore();

  const updateAnnotationRef = useRef(null);
  updateAnnotationRef.current = useUpdateAnnotation();
  const toggleStripTypeRef = useRef(null);
  toggleStripTypeRef.current = useToggleAnnotationStripType();

  return useMemo(
    () => ({
      dispatch,
      store,
      getThreedEditor: getActiveThreedEditor,
      updateAnnotation: (...args) => updateAnnotationRef.current(...args),
      toggleStripType: (...args) => toggleStripTypeRef.current(...args),
    }),
    [dispatch, store]
  );
}
