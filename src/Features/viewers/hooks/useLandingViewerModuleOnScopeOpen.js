import { useEffect, useRef } from "react";
import { useDispatch, useSelector, useStore } from "react-redux";
import { useSearchParams } from "react-router-dom";

import {
  setModuleEditorKey,
  setPendingLandingCamera3d,
  setSelectedViewerKey,
} from "../viewersSlice";
import { setPovViewerMode } from "Features/pov/povSlice";
import { setPopperHidden } from "Features/popperMapListings/popperMapListingsSlice";
import { setScaleFigureEnabled } from "Features/scaleFigure/scaleFigureSlice";
import { setEditorGridEnabled } from "Features/editorGrid/editorGridSlice";
import { setShowCreateBaseMapSection } from "Features/mapEditor/mapEditorSlice";

import { selectSelectedScopeConfiguration } from "Features/scopeConfig/utils/scopeConfigSelectors";

import getInitScopeId from "Features/init/services/getInitScopeId";
import { DEFAULT_EDITOR_KEY_BY_MODULE } from "Features/init/services/getInitEditorKeyByModule";
import { isThreedFamilyViewerKey } from "../utils/threedViewerKeys";
import { isScopeReadOnlyForUser } from "App/db/ownership";
import getUserIdMaster from "Features/auth/utils/getUserIdMaster";
import getUserTrigram from "Features/auth/utils/getUserTrigram";

// Last scope whose landing was applied. Module-scoped so it survives
// LayoutDesktop remounts (dashboard round-trips); initialized from the
// persisted scope so a page refresh — same scope — restores the last visited
// module/editor (seeded from localStorage in viewersSlice) instead of
// re-landing on the default module. Must be read at import time, before any
// setSelectedScopeId dispatch rewrites initScopeId.
//
// The landing only applies to a scope OPEN (dashboard → scope, which remounts
// LayoutDesktop and this hook). Switching scope from the top bar while the
// layout stays mounted keeps the current module: the user asked for another
// scope, not for another module.
//
// Landing module: a scope the user can edit (own, public, or granted via
// editorsTrigrams) lands on the device's default module (Dessin by default);
// a READ-ONLY scope (someone else's private Krto) always lands on the Scope
// module — the overview table, the right place when nothing can be drawn.
//
// Configuration landing: the Krto configuration of the scope may declare view
// defaults (`landing`, schema in appConfig/utils/resolveAppConfig.js). An
// editable scope then lands on the Dessin module with the declared editor
// (e.g. the 3D one), whatever the device's default module, and gets the
// declared view toggles (templates popper hidden, scale figure, grid) and
// initial 3D camera pose.
let lastLandedScopeId = getInitScopeId();

// Last scope whose `landing.hideTemplatesPopper` was applied in this page
// session: the popper flag is not persisted, so a page refresh — which skips
// the landing — must hide it again.
let lastPopperSeededScopeId = null;

export default function useLandingViewerModuleOnScopeOpen() {
  const dispatch = useDispatch();
  const store = useStore();

  // data

  const selectedScopeId = useSelector((s) => s.scopes.selectedScopeId);
  const disable3D = useSelector((s) => s.appConfig.disable3D);
  // Read-only rule (same as useReadOnlyScope / the DB guard). The scope
  // record is mirrored from Dexie by dexieSyncService and may land AFTER
  // this hook's first run when the Krto was just downloaded by
  // PageScopeLoader: the landing waits for it (see the effect).
  const scope = useSelector((s) =>
    selectedScopeId ? s.scopes.scopesById?.[selectedScopeId] : undefined
  );
  const userProfile = useSelector((s) => s.auth.userProfile);
  const hasScopeRecord = Boolean(scope);
  const isReadOnlyScope = isScopeReadOnlyForUser(scope, {
    userId: getUserIdMaster(userProfile),
    trigram: getUserTrigram(userProfile),
  });
  // Device preference (Configuration > Données & préférences): the module a
  // scope lands on when opened from the dashboard. Dessin by default.
  const defaultModuleKey = useSelector(
    (s) => s.appConfig.defaultModuleKey ?? "MAP"
  );
  // A freshly created scope lands on the Dessin module (2D editor) — the
  // default-module landing is for reopening scopes that already have content.
  const landOnDrawScopeId = useSelector((s) => s.viewers.landOnDrawScopeId);
  const isNewScopeDrawLanding =
    Boolean(landOnDrawScopeId) && landOnDrawScopeId === selectedScopeId;
  // View defaults of the scope's Krto configuration (null when none). Needs
  // the scope record (configurationKey), like the read-only rule.
  const configurationLanding = useSelector(
    (s) => selectSelectedScopeConfiguration(s)?.landing ?? null
  );

  // honor ?viewer=3d deep link: don't reset the viewer to MAP when 3D is requested
  const [searchParams] = useSearchParams();
  const wants3dViewer = searchParams.get("viewer") === "3d";
  // ?mode=viewer shared link: always the Viewer module (key THREED). Read
  // from the URL, not from s.urlParams.viewerMode — this effect runs before
  // the parent's useApplyUrlParams sets the redux flag.
  const wantsViewerMode = searchParams.get("mode") === "viewer";

  // helpers

  // Lands on a module, always on its default editor (the 2D one for the
  // multi-editor modules) even if the module was left on another editor
  // earlier in the session. Single-editor modules have no entry to set.
  // `forcedEditorKey`: editor imposed by the configuration landing.
  function landOnModule(moduleKey, forcedEditorKey) {
    dispatch(setSelectedViewerKey(moduleKey));
    const editorKey =
      forcedEditorKey ?? DEFAULT_EDITOR_KEY_BY_MODULE[moduleKey];
    if (editorKey) {
      dispatch(setModuleEditorKey({ moduleKey, editorKey }));
    } else if (moduleKey === "POINT_OF_VIEW") {
      // POV keeps its own editor mode until it migrates to editorKeyByModule
      // (see useSwitchViewer).
      dispatch(setPovViewerMode("MAP"));
    }
  }

  // Whether this mount already saw a selected scope: true after the first
  // run with a scope, so later scope changes (top-bar switch) don't re-land.
  const hasSeenScopeInMountRef = useRef(false);

  // effects

  useEffect(() => {
    if (!selectedScopeId) return;
    const isNewScope = selectedScopeId !== lastLandedScopeId;
    const isScopeOpen = !hasSeenScopeInMountRef.current;
    const wantsLanding =
      isNewScope && isScopeOpen && (!wants3dViewer || disable3D);
    // The landing module depends on the scope record (read-only rule): wait
    // for dexieSyncService to mirror it, keeping the "scope open" event
    // pending — lastLandedScopeId / the ref are NOT consumed yet.
    // The configuration landing of a freshly created scope needs the record
    // too (configurationKey).
    if ((wantsLanding || isNewScopeDrawLanding) && !hasScopeRecord) return;
    lastLandedScopeId = selectedScopeId;
    hasSeenScopeInMountRef.current = true;

    // Configuration landing: editable scopes only (a read-only one lands on
    // the Scope module). A 3D editor is dropped when 3D is disabled.
    const landing = isReadOnlyScope ? null : configurationLanding;
    const landingEditorKey =
      landing?.editorKey &&
      !(disable3D && isThreedFamilyViewerKey(landing.editorKey))
        ? landing.editorKey
        : undefined;
    const applyLandingToggles = () => {
      // The popper flag follows the opened scope: shown again for a scope
      // without the default. Figure and grid are device preferences, only
      // ever turned on here.
      dispatch(setPopperHidden(Boolean(landing?.hideTemplatesPopper)));
      lastPopperSeededScopeId = selectedScopeId;
      if (landing?.showScaleFigure) dispatch(setScaleFigureEnabled(true));
      if (landing?.showGrid) dispatch(setEditorGridEnabled(true));
      // A scope without base map auto-opens the "create a base map" section
      // while the 2D editor is displayed (MainMapEditorV3), i.e. possibly
      // before this landing: the 3D editor shows its own hint instead.
      if (isThreedFamilyViewerKey(landingEditorKey)) {
        dispatch(setShowCreateBaseMapSection(false));
        // Initial 3D camera pose: handed to the 3D editor, which applies it
        // once its renderer is ready (ThreedLandingCamera).
        if (landing?.camera3d) {
          dispatch(setPendingLandingCamera3d(landing.camera3d));
        }
      }
    };

    // Read-only scope: the Scope module, whatever the device preference.
    // Editable scope: the device preference — with 3D disabled a 3D-family
    // default module lands on Dessin instead.
    const landingModuleKey = isReadOnlyScope
      ? "SCOPE"
      : disable3D && isThreedFamilyViewerKey(defaultModuleKey)
        ? "MAP"
        : defaultModuleKey;

    if (wantsViewerMode) {
      // Shared viewer link: the Viewer module, whatever the scope rights or
      // the device preference. On a scope open it lands on the module's
      // default editor; otherwise (refresh, viewer=3d) the editor is kept.
      // With 3D disabled the module stays selected — the effective editor is
      // already downgraded to 2D.
      if (wantsLanding) landOnModule("THREED");
      else dispatch(setSelectedViewerKey("THREED"));
    } else if (isNewScopeDrawLanding) {
      // Freshly created scope: straight to drawing.
      landOnModule("MAP", landingEditorKey);
      applyLandingToggles();
    } else if (wantsLanding) {
      // Landing module on scope OPEN, on its default editor. Skipped on
      // refresh / same-scope reopen, where the previous context is kept, on
      // the ?viewer=3d deep link, and on a top-bar scope switch (layout
      // still mounted: the current module stays). A module disabled on the
      // opened scope is corrected by useEnsureEnabledModule once scopeConfig
      // hydrates.
      if (landing) landOnModule("MAP", landingEditorKey);
      else landOnModule(landingModuleKey);
      applyLandingToggles();
    } else if (
      disable3D &&
      isThreedFamilyViewerKey(store.getState().viewers.selectedViewerKey)
    ) {
      // Correction only (config may settle after the first render): leave
      // non-3D modules — restored or user-chosen — alone.
      dispatch(setSelectedViewerKey("MAP"));
    }
    // selectedViewerKey is read via store.getState() and stays out of the
    // deps on purpose: re-running on every module switch would re-land.
  }, [
    selectedScopeId,
    wants3dViewer,
    wantsViewerMode,
    disable3D,
    isNewScopeDrawLanding,
    defaultModuleKey,
    hasScopeRecord,
    isReadOnlyScope,
    configurationLanding,
    dispatch,
  ]);

  // Page refresh / top-bar scope switch: no landing, but the templates popper
  // flag is not persisted and follows the scope — seed it once per scope
  // selection.
  useEffect(() => {
    if (!selectedScopeId || !hasScopeRecord) return;
    if (lastPopperSeededScopeId === selectedScopeId) return;
    lastPopperSeededScopeId = selectedScopeId;
    dispatch(
      setPopperHidden(
        !isReadOnlyScope && Boolean(configurationLanding?.hideTemplatesPopper)
      )
    );
  }, [
    selectedScopeId,
    hasScopeRecord,
    isReadOnlyScope,
    configurationLanding,
    dispatch,
  ]);
}
