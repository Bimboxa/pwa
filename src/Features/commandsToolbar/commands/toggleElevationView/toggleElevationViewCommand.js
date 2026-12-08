import PictureInPictureAltIcon from "@mui/icons-material/PictureInPictureAlt";

import { setElevationViewPinned } from "Features/baseMapTraces/baseMapTracesSlice";

import { EDITOR_2D } from "../../constants/commandEditors";

// « Vue de l'élévation »: keeps the preview popper of the base map traces
// (Features/baseMapTraces/PopperBaseMapTracePreview) on screen in the 2D
// editor, on the last VERTICAL base map whose trace was selected — instead
// of only while that trace is selected. The annotations selected in the
// editor are then highlighted on the elevation. Enabled while the editor
// draws at least one trace. `usesSelection`: the view reads the selected
// annotations, so the command stays in the toolbar while one is selected.
export default {
  key: "TOGGLE_ELEVATION_VIEW",
  usesSelection: true,
  label: "Vue de l'élévation",
  Icon: PictureInPictureAltIcon,
  editors: [EDITOR_2D],
  getState(ctx) {
    if (ctx.elevationViewPinned) return { enabled: true, active: true };
    if (!ctx.hasBaseMapTraces) {
      return {
        enabled: false,
        reason: "Affichez d'abord un fond de plan vertical (élévation)",
      };
    }
    return { enabled: true };
  },
  run(ctx, { dispatch, store }) {
    dispatch(
      setElevationViewPinned(
        !store.getState().baseMapTraces.elevationViewPinned
      )
    );
  },
};
