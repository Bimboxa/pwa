import { useEffect, useRef } from "react";

import { useDispatch, useSelector, useStore } from "react-redux";

import { triggerBaseMapsUpdate } from "Features/baseMaps/baseMapsSlice";
import { setToaster } from "Features/layout/layoutSlice";
import { setShowCreateBaseMapSection } from "Features/mapEditor/mapEditorSlice";

import { selectEffectiveViewerKey } from "Features/viewers/utils/effectiveViewerKey";

import useBaseMaps from "Features/baseMaps/hooks/useBaseMaps";
import useCreateBaseMapFromImage from "Features/baseMaps/hooks/useCreateBaseMapFromImage";
import useReadOnlyScope from "Features/scopes/hooks/useReadOnlyScope";
import useBaseMapFileDropHandlers from "Features/threedEditor/hooks/useBaseMapFileDropHandlers";

import NoBaseMapHint from "Features/baseMaps/components/NoBaseMapHint";

import db from "App/db/db";
import getBlankBaseMapGeometry, {
  getBlankBaseMapPrintZone,
} from "Features/baseMaps/utils/getBlankBaseMapGeometry";
import canFireCommandHotkey from "Features/commandsToolbar/utils/canFireCommandHotkey";
import { setPendingBaseMapDropFiles } from "Features/mapEditor/services/pendingBaseMapDropFiles";

// Default blank page of the « F » key: A3 landscape, 1:50.
const BLANK_PAGE = { format: "paysage", size: "A3", scale: 50 };
const DEFAULT_NAME = "Page blanche";

// 2D editor of a scope without base map (none visible in the scope — the
// folders hidden for the scope do not count): the same hint as the 3D editor
// (NoBaseMapHint, see ThreedBaseMapFileDrop), laid over the empty editor.
// - the button opens the "create a base map" section;
// - a file dropped on the editor (`containerRef`) opens it with the file;
// - « F » creates the default blank page right away (A3 landscape, 1:50),
//   which becomes the main base map. No placement step here, unlike the 3D
//   CREATE_BLANK_BASE_MAP command.
// Mounted by MainMapEditorV3, which stays mounted under the other modules
// and slides off-screen in 3D: everything is gated on the 2D plan editor
// being the one displayed.
export default function MapNoBaseMapHint({ containerRef }) {
  const dispatch = useDispatch();
  const store = useStore();

  // strings

  const dropS = "Glissez-déposez une image ou un PDF dans l'éditeur";
  const failedS = "Impossible de créer la page blanche.";

  // data

  const scopeId = useSelector((s) => s.scopes.selectedScopeId);
  const is2dPlanEditorDisplayed = useSelector((s) => {
    const key = selectEffectiveViewerKey(s);
    return key === "MAP" || key === "BASE_MAPS";
  });
  const showCreateSection = useSelector(
    (s) => s.mapEditor.showCreateBaseMapSection
  );
  // undefined while the query loads: no hint flash on scope open
  const { value: baseMaps } = useBaseMaps();
  const { isReadOnly } = useReadOnlyScope();
  const createBaseMapFromImage = useCreateBaseMapFromImage();

  // helpers

  const hasNoBaseMap =
    Boolean(scopeId) && Array.isArray(baseMaps) && baseMaps.length === 0;
  const show = hasNoBaseMap && is2dPlanEditorDisplayed;
  const canCreateBlankPage = show && !showCreateSection && !isReadOnly;

  // values read inside the keydown listener
  const createRef = useRef(createBaseMapFromImage);
  useEffect(() => {
    createRef.current = createBaseMapFromImage;
  });

  // handlers — file drop: every file opens the create section

  useBaseMapFileDropHandlers(containerRef, {
    enabled: show,
    hasBaseMap: false,
    onModelDrop: ({ allFiles }) => {
      setPendingBaseMapDropFiles(allFiles);
      dispatch(setShowCreateBaseMapSection(true));
    },
  });

  // handlers — « F »: default blank page

  useEffect(() => {
    if (!canCreateBlankPage) return undefined;
    let creating = false;

    async function createBlankPage() {
      if (creating) return;
      creating = true;
      try {
        const projectId = store.getState().projects.selectedProjectId;
        const count = projectId
          ? await db.baseMaps
              .where("projectId")
              .equals(projectId)
              .filter((bm) => Boolean(bm.whitePage) && !bm.deletedAt)
              .count()
          : 0;
        const { pixelWidth, pixelHeight, meterByPx } =
          getBlankBaseMapGeometry(BLANK_PAGE);
        // listing left out: the first visible folder, created when the
        // project has none (useEnsureBaseMapListing)
        const created = await createRef.current({
          whitePage: { width: pixelWidth, height: pixelHeight },
          name: `${DEFAULT_NAME} ${count + 1}`,
          meterByPx,
          orientation: "HORIZONTAL",
          printZone: getBlankBaseMapPrintZone({
            ...BLANK_PAGE,
            pixelWidth,
            pixelHeight,
          }),
        });
        if (!created?.id) {
          dispatch(setToaster({ message: failedS, severity: "error" }));
          return;
        }
        dispatch(triggerBaseMapsUpdate());
      } catch (error) {
        console.error("[MapNoBaseMapHint] blank page creation failed", error);
        dispatch(setToaster({ message: failedS, severity: "error" }));
      } finally {
        creating = false;
      }
    }

    const handleKeyDown = (e) => {
      if (e.key?.toLowerCase?.() !== "f" || e.shiftKey) return;
      if (!canFireCommandHotkey(e, store.getState())) return;
      e.preventDefault();
      createBlankPage();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [canCreateBlankPage, dispatch, store, failedS]);

  // render

  if (!show) return null;

  return <NoBaseMapHint dropS={dropS} />;
}
