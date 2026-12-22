import { useEffect, useRef } from "react";
import { useDispatch, useSelector } from "react-redux";

import {
  setSelectedBaseMapsListingId,
  setSelectedMainBaseMapId,
} from "../mapEditorSlice";
import { setBaseMapsGridSelectedBaseMapId } from "Features/baseMapsGrid/baseMapsGridSlice";

import { useLiveQuery } from "dexie-react-hooks";

import db from "App/db/db";

import useBaseMaps from "Features/baseMaps/hooks/useBaseMaps";
import useDisabledBaseMapListingIds from "Features/baseMapEditor/hooks/useDisabledBaseMapListingIds";

// Scope-open guarantee: once the base maps and the scope record are loaded,
// a base map of an ENABLED listing (scope.baseMapsSettings.disabledListingIds)
// is selected as the main base map if one exists. The project-keyed selectors
// (useInitSelectedMainBaseMap, useAutoSelectMainBaseMap) never re-evaluate
// the selection on a scope change, so scope B could open on scope A's base
// map — possibly of a listing disabled for B — or on no base map at all.
//
// When the scope has no enabled base map at all (new project, "empty"
// scope), a selection left by ANOTHER project is cleared instead: nothing of
// the previous project may show up in the new one.
//
// One pass per scope open (re-armed on the dashboard round-trip): a later
// deliberate deselection by the user is not overridden.
//
// Hidden-folder follow-up: when a folder is hidden from the SCOPE module
// while one of its base maps is the main one (or the grid's selected sheet),
// the main switches to the first base map of a visible folder (none left ->
// no main), and the stale grid selection is cleared. A hidden folder does not
// exist for the scope: nothing may keep showing one of its base maps.
export default function useAutoSelectEnabledBaseMapOnScopeOpen() {
  const dispatch = useDispatch();

  // data

  const scopeId = useSelector((s) => s.scopes.selectedScopeId);
  const projectId = useSelector((s) => s.projects.selectedProjectId);
  const selectedBaseMapId = useSelector((s) => s.mapEditor.selectedBaseMapId);
  const gridSelectedBaseMapId = useSelector(
    (s) => s.baseMapsGrid.selectedBaseMapId
  );
  // undefined until the live query resolves — the "loaded" signal. Every
  // base map, hidden folders included: the stale main must still be found
  // to know it belongs to a hidden folder.
  const { value: baseMaps } = useBaseMaps({ includeDisabledListings: true });
  // The live query keeps serving the PREVIOUS project's list (every base map
  // on the dashboard, where no project is selected) until the new one
  // resolves: the list seen when the project changed is not a loaded one.
  const staleBaseMapsRef = useRef({ projectId, baseMaps });
  if (staleBaseMapsRef.current.projectId !== projectId) {
    staleBaseMapsRef.current = { projectId, baseMaps };
  }
  const baseMapsLoaded =
    baseMaps !== undefined && baseMaps !== staleBaseMapsRef.current.baseMaps;
  const { disabledListingIds, synced } = useDisabledBaseMapListingIds();
  // Folder and project of the two selections, read by id (raw rows): the
  // project list above leaves out some base maps (other project, detail,
  // blocks...), and a selection it does not hold must still be recognised as
  // hidden, or as left over from another project.
  const selectedListingIds = useLiveQuery(async () => {
    const [main, grid] = await Promise.all(
      [selectedBaseMapId, gridSelectedBaseMapId].map((id) =>
        id ? db.baseMaps.get(id) : null
      )
    );
    return {
      mainId: selectedBaseMapId,
      main: main?.listingId ?? null,
      mainProjectId: main?.projectId ?? null,
      gridId: gridSelectedBaseMapId,
      grid: grid?.listingId ?? null,
      gridProjectId: grid?.projectId ?? null,
    };
  }, [selectedBaseMapId, gridSelectedBaseMapId]);

  // helpers

  const isEnabled = (bm) => !disabledListingIds.includes(bm?.listingId);

  // effects

  const doneScopeIdRef = useRef(null);

  useEffect(() => {
    if (!scopeId) {
      doneScopeIdRef.current = null;
      return;
    }
    if (doneScopeIdRef.current === scopeId) return;
    if (!projectId || !baseMapsLoaded || !synced) return;
    // the raw rows of the selections must be the current ones
    if (
      !selectedListingIds ||
      selectedListingIds.mainId !== selectedBaseMapId ||
      selectedListingIds.gridId !== gridSelectedBaseMapId
    )
      return;

    // Filter the base maps (not the listings), same rule as the selectors.
    const enabledBaseMaps = (baseMaps ?? []).filter(isEnabled);

    doneScopeIdRef.current = scopeId;

    // Sheet of another project left selected in the base maps grid.
    const isFromOtherProject = (rowProjectId) =>
      Boolean(rowProjectId) && rowProjectId !== projectId;
    if (isFromOtherProject(selectedListingIds.gridProjectId)) {
      dispatch(setBaseMapsGridSelectedBaseMapId(null));
    }

    if (enabledBaseMaps.some((bm) => bm.id === selectedBaseMapId)) return;
    if (enabledBaseMaps.length === 0) {
      // Nothing to select: at least drop the previous project's base map.
      if (isFromOtherProject(selectedListingIds.mainProjectId)) {
        console.log("[AUTO] clear the previous project's main baseMap");
        dispatch(setSelectedBaseMapsListingId(null));
        dispatch(setSelectedMainBaseMapId(null));
      }
      return;
    }

    const baseMap0 = enabledBaseMaps[0];
    console.log("[AUTO] select enabled baseMap on scope open", baseMap0.id);
    dispatch(setSelectedBaseMapsListingId(baseMap0.listingId));
    dispatch(setSelectedMainBaseMapId(baseMap0.id));
  }, [
    scopeId,
    projectId,
    baseMaps,
    baseMapsLoaded,
    disabledListingIds,
    synced,
    selectedBaseMapId,
    gridSelectedBaseMapId,
    selectedListingIds,
    dispatch,
  ]);

  // Folder hidden while one of its base maps is selected. The test is "the
  // selection belongs to a hidden folder", not "the selection is not in the
  // enabled list": a deliberate deselection (or a deleted base map) must not
  // trigger a re-selection here.
  useEffect(() => {
    if (!scopeId || baseMaps === undefined || !synced) return;
    if (disabledListingIds.length === 0 || !selectedListingIds) return;
    // the live query may still hold the previous selection's folders
    if (
      selectedListingIds.mainId !== selectedBaseMapId ||
      selectedListingIds.gridId !== gridSelectedBaseMapId
    )
      return;
    const isHidden = (listingId) =>
      Boolean(listingId) && disabledListingIds.includes(listingId);

    if (isHidden(selectedListingIds.main)) {
      const next = (baseMaps ?? []).find(isEnabled) ?? null;
      console.log(
        "[AUTO] main baseMap folder hidden, switch to",
        next?.id ?? null
      );
      dispatch(setSelectedBaseMapsListingId(next?.listingId ?? null));
      dispatch(setSelectedMainBaseMapId(next?.id ?? null));
    }
    if (isHidden(selectedListingIds.grid)) {
      dispatch(setBaseMapsGridSelectedBaseMapId(null));
    }
  }, [
    scopeId,
    baseMaps,
    disabledListingIds,
    synced,
    selectedBaseMapId,
    gridSelectedBaseMapId,
    selectedListingIds,
    dispatch,
  ]);
}
