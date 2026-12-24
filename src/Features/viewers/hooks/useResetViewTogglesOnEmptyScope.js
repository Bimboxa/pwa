import { useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";

import { setAnchorNetworksVisible } from "Features/anchorNetworks/anchorNetworksSlice";
import { setElevationViewPinned } from "Features/baseMapTraces/baseMapTracesSlice";
import { setEditorGridEnabled } from "Features/editorGrid/editorGridSlice";
import {
  setPopperHidden,
  setShowOffsetZones,
  setShowSectionMarks,
} from "Features/popperMapListings/popperMapListingsSlice";
import { setReferencePointsVisible } from "Features/referencePoints/referencePointsSlice";
import { setScaleFigureEnabled } from "Features/scaleFigure/scaleFigureSlice";
import { setAnnotationTemplatesHidden } from "Features/scopeVisibility/scopeVisibilitySlice";

import { selectSelectedScopeConfiguration } from "Features/scopeConfig/utils/scopeConfigSelectors";

import useHasNoBaseMap from "Features/baseMaps/hooks/useHasNoBaseMap";
import useReadOnlyScope from "Features/scopes/hooks/useReadOnlyScope";

import { LEVEL_PLANES_TEMPLATE_ID } from "Features/annotations/utils/templatelessAnnotations";

// The base maps query keeps its previous result for an instant after a scope
// switch: the "no base map" test must hold this long before it is trusted.
const SETTLE_DELAY_MS = 400;

// Scopes whose view toggles were reset in this page session: once per scope,
// so what the user turns back on stays on.
const resetScopeIds = new Set();

// A scope started empty (no base map) starts with a bare editor: every
// display toggle of the commands toolbar is turned off — annotations panel
// (templates popper), grid, scale figure, elevation view, reference points,
// section marks, offset zones, anchor networks, level planes. The drawing
// tools turn their own display back on when armed.
// Skipped for a read-only scope and for a scope whose Krto configuration
// declares its own view defaults (`landing`, e.g. the base-map-less « 3D »
// configuration, which wants its figure and grid) — see
// useLandingViewerModuleOnScopeOpen. Must be called AFTER that hook: its
// effects seed the popper flag on scope open, this one has the last word.
export default function useResetViewTogglesOnEmptyScope() {
  const dispatch = useDispatch();

  // data

  const scopeId = useSelector((s) => s.scopes.selectedScopeId);
  // The configuration and the read-only rule both need the scope record.
  const hasScopeRecord = useSelector((s) =>
    Boolean(scopeId && s.scopes.scopesById?.[scopeId])
  );
  const hasConfigurationLanding = useSelector((s) =>
    Boolean(selectSelectedScopeConfiguration(s)?.landing)
  );
  const hasNoBaseMap = useHasNoBaseMap();
  const { isReadOnly } = useReadOnlyScope();

  // effects

  useEffect(() => {
    if (!scopeId || !hasScopeRecord || !hasNoBaseMap) return undefined;
    if (isReadOnly || hasConfigurationLanding) return undefined;
    if (resetScopeIds.has(scopeId)) return undefined;

    const timer = setTimeout(() => {
      resetScopeIds.add(scopeId);
      dispatch(setPopperHidden(true));
      dispatch(setEditorGridEnabled(false));
      dispatch(setScaleFigureEnabled(false));
      dispatch(setElevationViewPinned(false));
      dispatch(setReferencePointsVisible(false));
      dispatch(setShowSectionMarks(false));
      dispatch(setShowOffsetZones(false));
      dispatch(setAnchorNetworksVisible(false));
      dispatch(
        setAnnotationTemplatesHidden({
          ids: [LEVEL_PLANES_TEMPLATE_ID],
          hidden: true,
        })
      );
    }, SETTLE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [
    scopeId,
    hasScopeRecord,
    hasNoBaseMap,
    isReadOnly,
    hasConfigurationLanding,
    dispatch,
  ]);
}
