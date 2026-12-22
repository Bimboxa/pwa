import { useDispatch, useSelector } from "react-redux";

import {
  setSoloBusinessObjectGroup,
  setSoloBusinessObjectId,
} from "../businessObjectsSlice";
import { setZoomTo } from "Features/mapEditor/mapEditorSlice";
import { setHideMainBaseMapAnnotationsIn3d } from "Features/threedEditor/threedEditorSlice";

import useSelectMainBaseMap from "Features/threedEditor/hooks/useSelectMainBaseMap";

// The row's filter icon toggles the object's SOLO display: the editors show
// only the annotations linked to it or to its descendants (useAnnotationsV2
// filter keyed on soloBusinessObjectId), the base map switches and zooms
// to the object's MAIN annotation (the one on the active base map first),
// else to the first linked annotation. Re-clicking the icon restores the full
// display. Display only: the row CLICK owns the selection (zonings.soloZone
// pattern), so the solo survives every selection change.
// The solo never touches the base map IMAGES: the switch goes through
// useSelectMainBaseMap (image eyes carried across the main swap, no-op on
// the active base map) — a hidden image stays hidden. Only the annotations
// of the new main are forced on, the solo would show nothing otherwise.
// `groupKey` (rows of « Décomposer par groupe »): the solo is narrowed to the
// object's annotations of that annotation group ("" = without group);
// `soloAnnotations` are then the ones of the group.
// `annotationListingKey` (rows of « Ventiler par liste d'annotations »):
// same narrowing on one annotation listing ("" = without listing).
export default function useToggleBusinessObjectSolo() {
  const dispatch = useDispatch();

  const soloBusinessObjectId = useSelector(
    (s) => s.businessObjects.soloBusinessObjectId
  );
  const soloAnnotationGroupKey = useSelector(
    (s) => s.businessObjects.soloAnnotationGroupKey ?? null
  );
  const soloAnnotationListingKey = useSelector(
    (s) => s.businessObjects.soloAnnotationListingKey ?? null
  );
  const selectedBaseMapId = useSelector((s) => s.mapEditor.selectedBaseMapId);
  const selectMainBaseMap = useSelectMainBaseMap();

  return (
    businessObject,
    soloAnnotations,
    mainAnnotations,
    { groupKey = null, annotationListingKey = null } = {}
  ) => {
    if (!businessObject) return;

    // toggle off: re-click on the soloed row restores the full display
    if (
      businessObject.id === soloBusinessObjectId &&
      groupKey === soloAnnotationGroupKey &&
      annotationListingKey === soloAnnotationListingKey
    ) {
      dispatch(setSoloBusinessObjectId(null));
      return;
    }

    if (groupKey == null && annotationListingKey == null)
      dispatch(setSoloBusinessObjectId(businessObject.id));
    else
      dispatch(
        setSoloBusinessObjectGroup({
          id: businessObject.id,
          groupKey,
          annotationListingKey,
        })
      );

    // Camera target: main annotation on the active base map → first main
    // annotation → first linked annotation (own + descendants', tree order).
    const mains = mainAnnotations ?? [];
    const target =
      mains.find((a) => a.baseMapId === selectedBaseMapId) ??
      mains[0] ??
      soloAnnotations?.[0];
    if (target?.baseMapId && target.baseMapId !== selectedBaseMapId) {
      selectMainBaseMap(target.baseMapId);
      dispatch(setHideMainBaseMapAnnotationsIn3d(false));
    }
    if (target?.points?.length > 0) {
      dispatch(setZoomTo(target.points[0]));
    } else if (target?.x != null) {
      dispatch(setZoomTo({ x: target.x, y: target.y }));
    }
  };
}
