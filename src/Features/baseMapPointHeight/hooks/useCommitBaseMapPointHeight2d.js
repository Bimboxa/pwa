import { useDispatch } from "react-redux";

import { setBaseMapPointHeightPick } from "Features/baseMaps/baseMapsSlice";
import { setToaster } from "Features/layout/layoutSlice";

import getBaseMapTransform from "Features/baseMaps/js/getBaseMapTransform";
import getReferencePointWorldFromBaseMapPx from "Features/referencePoints/utils/getReferencePointWorldFromBaseMapPx";

import { NO_BASE_MAP_UNDER_CURSOR_MESSAGE } from "../constants/baseMapPointHeight";

// Commit of the 2D pick: (points) => void, `points` being the single clicked
// point in the pixel frame of `baseMap`'s annotations. The point must lie
// inside the image; its current absolute altitude is handed to
// DialogBaseMapPointHeight. The tool stays armed.
export default function useCommitBaseMapPointHeight2d(baseMap) {
  const dispatch = useDispatch();

  return function commitBaseMapPointHeight2d(points) {
    const px = points?.[0];
    const imageSize = baseMap?.getImageSize?.();
    const isInside =
      px &&
      imageSize?.width &&
      imageSize?.height &&
      px.x >= 0 &&
      px.y >= 0 &&
      px.x <= imageSize.width &&
      px.y <= imageSize.height;
    if (!isInside) {
      dispatch(
        setToaster({ message: NO_BASE_MAP_UNDER_CURSOR_MESSAGE, isError: true })
      );
      return;
    }
    const transform = getBaseMapTransform(baseMap);
    let worldY = getReferencePointWorldFromBaseMapPx(px, baseMap)?.y;
    // Without a scale, every point of a HORIZONTAL base map still shares the
    // altitude of its plane.
    if (!Number.isFinite(worldY) && transform.orientation !== "VERTICAL") {
      worldY = transform.position.y;
    }
    if (!Number.isFinite(worldY)) {
      dispatch(
        setToaster({
          message: "Échelle du fond de plan requise",
          isError: true,
        })
      );
      return;
    }
    dispatch(setBaseMapPointHeightPick({ baseMapId: baseMap.id, worldY }));
  };
}
