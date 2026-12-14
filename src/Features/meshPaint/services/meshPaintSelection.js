import {
  setSelectedItem,
  setShowAnnotationsProperties,
  setSubSelection,
} from "Features/selection/selectionSlice";
import { setToaster } from "Features/layout/layoutSlice";
import { setHighlightedMeshPaintId } from "Features/meshPaint/meshPaintSlice";

import deleteMeshPaintsService from "Features/meshPaint/services/deleteMeshPaintsService";
import { buildMeshPaintSelectionItem } from "Features/meshPaint/utils/meshPaintPartId";

// Selection of ONE painted part (db.meshPaints row) as a sub-selection of its
// host annotation — see utils/meshPaintPartId.js. Shared by the 3D click, the
// Tab cycle, the part's toolbar / panel and the Delete hotkey.

/**
 * Selects a painted part: the host's selection item + the part id, and the
 * 3D highlight (stipple / line) of the paint.
 *
 * @param {{dispatch: Function, hostItem: Object, paintId: string}} params
 *   hostItem: selection item of the host annotation (type NODE).
 */
export function selectMeshPaintPart({ dispatch, hostItem, paintId }) {
  dispatch(setSelectedItem(buildMeshPaintSelectionItem(hostItem, paintId)));
  dispatch(setShowAnnotationsProperties(true));
  dispatch(setHighlightedMeshPaintId(paintId));
}

/**
 * From a selected painted part back to its host annotation (the host stays
 * the selected node, only the sub-selection and the highlight are dropped).
 */
export function selectMeshPaintHost(dispatch) {
  dispatch(setSubSelection({ partId: null, partType: null }));
  dispatch(setHighlightedMeshPaintId(null));
}

/**
 * Removes the selected painted part (undoable) and returns to its host. The
 * host itself is never deleted.
 *
 * @param {{dispatch: Function, paintId: string}} params
 * @returns {Promise<boolean>} whether the paint was removed.
 */
export async function deleteSelectedMeshPaint({ dispatch, paintId }) {
  if (!paintId) return false;
  try {
    await deleteMeshPaintsService({ ids: [paintId] });
    selectMeshPaintHost(dispatch);
    return true;
  } catch (error) {
    console.error("[meshPaint] delete selected paint", error);
    dispatch(
      setToaster({
        message: error?.message || "Suppression de la peinture impossible",
        isError: true,
      })
    );
    return false;
  }
}
