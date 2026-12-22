import { lazy, Suspense, useMemo, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useLiveQuery } from "dexie-react-hooks";

import db from "App/db/db";

import { setToaster } from "Features/layout/layoutSlice";

import useAppConfig from "Features/appConfig/hooks/useAppConfig";
import useAnnotationsAutoRun from "../hooks/useAnnotationsAutoRun";
import useDeleteProcedureOutputs from "../hooks/useDeleteProcedureOutputs";
import useProcedurePaintOutputs from "../hooks/useProcedurePaintOutputs";
import notifyProcedureRunResult from "../utils/notifyProcedureRunResult";
import getProcedureOutputs from "../services/getProcedureOutputs";
import {
  formatDeleteOutputsTitle,
  formatDeletedOutputsMessage,
} from "../utils/formatProcedureOutputsCount";

import {
  Box,
  IconButton,
  Button,
  Tooltip,
  CircularProgress,
} from "@mui/material";
import { PlayArrow, Refresh, DeleteSweep } from "@mui/icons-material";

/**
 * play / reset / refresh buttons for an ANNOTATIONS_CREATOR procedure run over
 * a set of source annotations.
 *
 * `autoCreatedFrom` is ALWAYS a source annotation id: procedures that track
 * sources per output (fromPolygonsToBim) tag each created annotation with its
 * own source polygon id; the run-level id passed to play (first of the set) is
 * only a fallback for untagged annotations. The run also stamps
 * `autoCreatedByProcedureKey` on every output. Reset/refresh act on every
 * annotation whose `autoCreatedFrom` belongs to `sourceAnnotationIds` AND
 * whose procedure key is this one — so procedure A never deletes what
 * procedure B created from the same source. Legacy rows (no procedure key)
 * match any procedure. The painted parts of a procedure that paints
 * (registry `outputKind: "MESH_PAINTS"`) are counted and swept the same way
 * (useDeleteProcedureOutputs).
 *
 * - Toolbar: a single source annotation → set = [annotation.id].
 * - Listing popper: all annotations of the source template → set = their ids,
 *   so deleting from the template removes everything the procedure created from
 *   any of its annotations.
 * - "Dessin auto" panel: standardRun = true → play runs the standard flow
 *   (sourceListingId / source-less) instead of the selection flow; set = all
 *   annotations linked to the procedure on the base map (reset scope).
 */
// (callers still pass a `baseMapId` prop; it became unused when the
// reset/refresh scope moved to autoCreatedFrom over the whole project)
export default function ProcedureActionButtons({
  procedureKey,
  sourceAnnotationIds,
  sourceListingId = null,
  standardRun = false,
  disabled = false,
  // Labelled play ("Lancer"): a text button with the play icon, rendered
  // LAST so it sits at the right end of a dialog footer.
  playLabel = null,
  // Listing-level launch: a run always replaces the previous outputs (reset
  // then apply — the standard flow would duplicate them otherwise), so play
  // IS the re-run and the separate refresh button is hidden. The label
  // switches to "Relancer" once outputs exist.
  relaunchOnPlay = false,
  // Called once a run (play / re-run) is over, with its result — lets a host
  // dialog close itself. Not called by the reset alone.
  onRunDone = null,
}) {
  const dispatch = useDispatch();

  // data

  const run = useAnnotationsAutoRun();
  const deleteOutputs = useDeleteProcedureOutputs();

  const appConfig = useAppConfig();
  const procedure = (appConfig?.automatedAnnotationsProcedures ?? []).find(
    (p) => p.key === procedureKey
  );

  const annotationsUpdatedAt = useSelector(
    (s) => s.annotations.annotationsUpdatedAt
  );

  // helpers

  const sourceIds = sourceAnnotationIds ?? [];
  const sourceKey = sourceIds.join(",");

  // annotations created from any of the source annotations — display only
  // (the reset count in the tooltip / disabled state). The reset itself
  // re-reads the outputs from Dexie at call time (getProcedureOutputs), so a
  // "Relancer" never relies on this React state being up to date.
  const projectId = useSelector((s) => s.projects.selectedProjectId);
  const createdAnnotations = useLiveQuery(
    () =>
      getProcedureOutputs({
        projectId,
        procedureKey,
        sourceAnnotationIds: sourceIds,
        chainedProcedureKeys: procedure?.chainedProcedureKeys,
        procedures: appConfig?.automatedAnnotationsProcedures,
      }),
    [sourceKey, projectId, procedureKey, annotationsUpdatedAt]
  );

  // state

  const [running, setRunning] = useState(false);
  const [paramsDialogOpen, setParamsDialogOpen] = useState(false);

  // helpers

  const paintOutputs = useProcedurePaintOutputs({
    procedureKey,
    sourceAnnotationIds: sourceIds,
  });
  const outputsCounts = {
    annotations: createdAnnotations?.length ?? 0,
    paints: paintOutputs.length,
  };
  const createdCount = outputsCounts.annotations + outputsCounts.paints;

  // helpers - procedure-specific params dialog (registry entry paramsDialog),
  // lazy-loaded like the procedure module itself. Only the single-source
  // selection flow opens it (the dialog reads/writes the source annotation).

  const paramsDialogLoader = procedure?.paramsDialog;
  const ParamsDialog = useMemo(
    () => (paramsDialogLoader ? lazy(paramsDialogLoader) : null),
    [paramsDialogLoader]
  );
  const usesParamsDialog =
    Boolean(ParamsDialog) && !standardRun && sourceIds.length === 1;

  const sourceAnnotation = useLiveQuery(async () => {
    if (!usesParamsDialog) return null;
    return db.annotations.get(sourceIds[0]);
  }, [usesParamsDialog, sourceKey, annotationsUpdatedAt]);

  // handlers

  async function applyProcedure(procedureParams) {
    const result = await run(
      standardRun
        ? {
            // standard flow (listing / source-less): the run recomputes its
            // sources; sourceIds only provides the untagged-output fallback.
            sourceListingId,
            procedureKey,
            autoCreatedFrom: sourceIds[0],
          }
        : {
            procedureKey,
            sourceAnnotationIds: sourceIds,
            // fallback source tag for annotations the procedure leaves
            // untagged; reset matches by source-id set membership.
            autoCreatedFrom: sourceIds[0],
            procedureParams,
          }
    );
    notifyProcedureRunResult(dispatch, result);
    onRunDone?.(result);
  }

  // Reset = sweep every live output of this procedure from these sources,
  // read fresh from Dexie (not from the liveQuery state above): "Relancer"
  // chains reset → run in one handler and must delete the previous drawing
  // BEFORE the new one is committed, whatever the render timing.
  // includeKept: the explicit « Supprimer » also deletes what the procedure
  // keeps across its relaunches (registry `keptOutputs`).
  async function resetProcedure({ includeKept = false } = {}) {
    const message = formatDeletedOutputsMessage(
      await deleteOutputs({
        procedureKey,
        sourceAnnotationIds: sourceIds,
        includeKept,
      })
    );
    if (message) dispatch(setToaster({ message }));
  }

  async function handlePlay() {
    if (running) return;
    if (usesParamsDialog) {
      setParamsDialogOpen(true);
      return;
    }
    setRunning(true);
    try {
      await applyProcedure();
    } finally {
      setRunning(false);
    }
  }

  // Refresh goes through the dialog too: the reset must only happen once the
  // user confirms (closing the dialog must leave the outputs untouched).
  const refreshViaDialogRef = useRef(false);

  async function handleParamsDialogConfirm(procedureParams) {
    setParamsDialogOpen(false);
    if (running) return;
    const isRefresh = refreshViaDialogRef.current;
    refreshViaDialogRef.current = false;
    setRunning(true);
    try {
      if (isRefresh) await resetProcedure();
      await applyProcedure(procedureParams);
    } finally {
      setRunning(false);
    }
  }

  async function handleReset() {
    if (running) return;
    setRunning(true);
    try {
      await resetProcedure({ includeKept: true });
    } finally {
      setRunning(false);
    }
  }

  async function handleRefresh() {
    if (running) return;
    // Params-dialog procedures: always re-open the dialog (pre-filled with
    // the stored values) so the distances can be adjusted before the re-run;
    // the reset happens on confirm.
    if (usesParamsDialog) {
      refreshViaDialogRef.current = true;
      setParamsDialogOpen(true);
      return;
    }
    setRunning(true);
    try {
      await resetProcedure();
      await applyProcedure();
    } finally {
      setRunning(false);
    }
  }

  // render

  const isRelaunch = relaunchOnPlay && createdCount > 0;
  const playTooltipS = isRelaunch
    ? "Relancer (supprimer puis appliquer)"
    : "Appliquer la procédure";
  const playLabelS = isRelaunch && playLabel ? "Relancer" : playLabel;

  const playButton = (
    <Tooltip title={playTooltipS}>
      <span>
        <Button
          variant="contained"
          color="secondary"
          size="small"
          // relaunchOnPlay: reset first whatever the (possibly stale) count —
          // resetProcedure re-reads the outputs and is a no-op without any.
          onClick={relaunchOnPlay ? handleRefresh : handlePlay}
          disabled={running || disabled}
          startIcon={playLabel ? <PlayArrow /> : undefined}
          sx={
            playLabel
              ? { ml: 0.5, borderRadius: 5 }
              : { minWidth: 0, px: 0.75, py: 0.25, borderRadius: 5 }
          }
        >
          {playLabelS ?? <PlayArrow sx={{ fontSize: 18 }} />}
        </Button>
      </span>
    </Tooltip>
  );

  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 0.25 }}>
      {running && <CircularProgress size={14} sx={{ mr: 0.5 }} />}
      {!playLabel && playButton}
      <Tooltip title={formatDeleteOutputsTitle(outputsCounts)}>
        <span>
          <IconButton
            size="small"
            onClick={handleReset}
            disabled={running || createdCount === 0}
          >
            <DeleteSweep sx={{ fontSize: 18 }} />
          </IconButton>
        </span>
      </Tooltip>
      {!relaunchOnPlay && (
        <Tooltip title="Relancer (supprimer puis appliquer)">
          <span>
            <IconButton
              size="small"
              onClick={handleRefresh}
              disabled={running || disabled}
            >
              <Refresh sx={{ fontSize: 18 }} />
            </IconButton>
          </span>
        </Tooltip>
      )}
      {playLabel && playButton}
      {ParamsDialog && paramsDialogOpen && (
        <Suspense fallback={null}>
          <ParamsDialog
            open
            annotation={sourceAnnotation}
            onClose={() => {
              refreshViaDialogRef.current = false;
              setParamsDialogOpen(false);
            }}
            onConfirm={handleParamsDialogConfirm}
          />
        </Suspense>
      )}
    </Box>
  );
}
