import { useDispatch, useSelector } from "react-redux";

import { setImageModeTitleBlock } from "Features/mapEditor/mapEditorSlice";

import useSelectedScope from "Features/scopes/hooks/useSelectedScope";
import useUpdateScope from "Features/scopes/hooks/useUpdateScope";

import DrawnTitleBlockSvg from "./DrawnTitleBlockSvg";
import DialogEditDrawnTitleBlockValues from "./DialogEditDrawnTitleBlockValues";

// Drawn title block of the capture frame: laid over the WHOLE frame (the
// frame is the printed sheet), scaled like the manifest cartouche (pt of the
// exported page → viewport px). Rasterized with the capture
// (data-capture-keep) as decor (left out of the AI input, composited back).
//
// Free field values live on `scope.metadata.drawnTitleBlockValues` (the
// manifest cartouche keeps `metadata.titleBlock`). Double-click, or the
// « Éditer » button of the Capture panel, opens the fields dialog.
export default function CaptureDrawnTitleBlockOverlay({
  rect,
  titleBlock,
  pageDims,
  bindings,
}) {
  const dispatch = useDispatch();

  // data

  const editing = useSelector((s) =>
    Boolean(s.mapEditor.imageModeTitleBlock?.editing)
  );
  const { value: scope } = useSelectedScope();
  const updateScope = useUpdateScope();

  // helpers

  const metadata = scope?.metadata || {};
  const values = metadata.drawnTitleBlockValues || {};
  const k = pageDims.width > 0 ? rect.width / pageDims.width : 0;

  // handlers

  function handleDoubleClick(e) {
    e.stopPropagation();
    e.preventDefault();
    dispatch(setImageModeTitleBlock({ editing: true }));
  }

  function handleCloseDialog() {
    dispatch(setImageModeTitleBlock({ editing: false }));
  }

  function handleSave(nextValues) {
    if (!scope?.id) return;
    updateScope({
      id: scope.id,
      metadata: {
        ...metadata,
        drawnTitleBlockValues: { ...values, ...nextValues },
      },
    });
  }

  // render

  if (!(k > 0)) return null;

  return (
    <g data-capture-keep data-capture-decor>
      <g
        transform={`translate(${rect.left}, ${rect.top}) scale(${k})`}
        onDoubleClick={handleDoubleClick}
      >
        <DrawnTitleBlockSvg
          titleBlock={titleBlock}
          pageDims={pageDims}
          values={values}
          bindings={bindings}
        />
      </g>
      <DialogEditDrawnTitleBlockValues
        open={editing}
        onClose={handleCloseDialog}
        titleBlock={titleBlock}
        values={values}
        onSave={handleSave}
      />
    </g>
  );
}
