import { useState } from "react";
import { useDispatch, useSelector, useStore } from "react-redux";
import { useLiveQuery } from "dexie-react-hooks";

import { setToaster } from "Features/layout/layoutSlice";
import {
  setListingActiveProcedureKey,
  setPendingProcedureLaunch,
} from "../annotationsAutoSlice";

import db from "App/db/db";

import useAppConfig from "Features/appConfig/hooks/useAppConfig";
import useRevolutionAxes from "Features/annotations/hooks/useRevolutionAxes";
import useDeleteProcedureOutputs from "../hooks/useDeleteProcedureOutputs";
import useListingProcedureSourceIds from "../hooks/useListingProcedureSourceIds";
import useProcedureOutputs from "../hooks/useProcedureOutputs";
import useProcedurePaintOutputs from "../hooks/useProcedurePaintOutputs";
import useRunProcedureReplacing from "../hooks/useRunProcedureReplacing";
import setListingProcedureParams from "../services/setListingProcedureParams";
import {
  formatDeleteOutputsTitle,
  formatDeletedOutputsMessage,
} from "../utils/formatProcedureOutputsCount";
import {
  getAxisParamOfProcedure,
  getAxisSystemListingId,
} from "Features/revolutionAxes/utils/getRevolutionAxisProcedures";
import startDrawFromTemplate, {
  resolveActiveToolForTemplate,
} from "Features/mapEditor/utils/startDrawFromTemplate";
import { isThreedFamilyViewerKey } from "Features/viewers/utils/threedViewerKeys";
import { selectEffectiveViewerKey } from "Features/viewers/utils/effectiveViewerKey";

import { Box, IconButton, Menu, MenuItem, Tooltip } from "@mui/material";
import { ExpandMore } from "@mui/icons-material";

import DialogProcedureLaunch from "./DialogProcedureLaunch";
import RowProcedureRun from "./RowProcedureRun";
import DialogProcedureAxisLaunch from "Features/revolutionAxes/components/DialogProcedureAxisLaunch";
import FieldRevolutionAxisSelect from "Features/revolutionAxes/components/FieldRevolutionAxisSelect";

const EMPTY = [];

/**
 * "Dessin auto" section of a listing, for the procedures linked to it
 * (`listing.procedureKeys`, edited in the listing properties), on one line:
 * active procedure name — launch button — procedure selector (only when the
 * listing links several procedures). Four launch flavours:
 *
 * - revolution-axis system (registry `sourceAnnotationTypes` REVOLUTION_AXIS
 *   + `paramsDialog` — château d'eau GO, réservoir): the play button opens
 *   DialogProcedureAxisLaunch (axis + vertical page, then cotes; create /
 *   update / delete per axis live in that dialog). The line reads "update"
 *   as soon as one axis launched from this listing carries outputs;
 * - listing parameters (registry `listingParams`, e.g. the axis the château
 *   d'eau surfaces revolve around): the parameters are edited right under
 *   the line (listing.procedureParams[key]) and the play button runs the
 *   procedure straight away, replace-on-rerun, the axis as source;
 * - drawn source (registry `drawSourceOnLaunch` + `paramsDialog` — e.g. the
 *   water surface of a pool): with no source on the base map yet, the play
 *   button ARMS THE DRAWING of the source template (the listing template
 *   linking the procedure through its `procedureKeys`); with
 *   `launchOnSourceCreated`, committing it auto-opens the params dialog
 *   (useHandleCommitDrawing → ProcedureAutoLaunchDialogOutlet) — without it
 *   the user comes back to the play button. With exactly one source, the
 *   play button opens that dialog on it (launch / update). Several sources
 *   fall back to the default dialog below;
 * - direct launch (registry `directLaunch` — a procedure without any option
 *   to pick, e.g. the pool « Quantités clé »): the play / refresh button
 *   runs it straight away on the listing's sources, replace-on-rerun;
 * - otherwise the play button opens DialogProcedureLaunch (procedure
 *   properties, number of source annotations concerned, launch buttons),
 *   sources from useListingProcedureSourceIds.
 *
 * While the procedure has live outputs from its sources — annotations
 * (getProcedureOutputs) or, for a procedure that paints (registry
 * `outputKind: "MESH_PAINTS"`), painted parts (getProcedurePaintOutputs) —
 * the line reads "update" (refresh icon) instead of "play" and a delete
 * button sweeps those outputs (useDeleteProcedureOutputs, same scope as the
 * reset of ProcedureActionButtons).
 *
 * Renders nothing when the listing links no procedure.
 *
 * Embedded use (PROCEDURE_ACTION block of an info): `procedureKey` locks the
 * band on that linked procedure (no selector, the shared active key is left
 * alone; nothing rendered when the listing does not link it), `disabled`
 * keeps it read-only (no launch, no delete) and `onBeforePlay(procedure)` is
 * awaited before any launch (e.g. to switch to a module that draws).
 */
export default function SectionListingProcedures({
  listingId,
  baseMapId,
  procedureKey = null,
  disabled = false,
  onBeforePlay = null,
  sx,
}) {
  const dispatch = useDispatch();
  const store = useStore();

  // strings

  const launchS = "Lancer la procédure";
  const updateS = "Mettre à jour (supprimer puis relancer)";
  const selectS = "Choisir la procédure";
  const missingParamsS = "Choisissez d'abord les paramètres de la procédure";
  const drawSourceS = "Dessiner l'annotation de départ";
  const noSourceTemplateS =
    "Aucun gabarit de la liste n'est lié à cette procédure.";
  const drawIn2dS =
    "Passez dans l'éditeur 2D pour dessiner l'annotation de départ.";
  const noSourceS =
    "Aucune annotation de départ sur ce fond de plan pour cette procédure.";

  // data

  const appConfig = useAppConfig();
  const procedures = appConfig?.automatedAnnotationsProcedures ?? [];

  const listing = useLiveQuery(
    () => (listingId ? db.listings.get(listingId) : null),
    [listingId]
  );

  const deleteOutputs = useDeleteProcedureOutputs();
  const runReplacing = useRunProcedureReplacing();
  const axes = useRevolutionAxes();
  // shared with the annotation toolbar band (RowProcedureActionAuto)
  const activeKey = useSelector(
    (s) => s.annotationsAuto.activeProcedureKeyByListingId[listingId]
  );

  // state

  const [menuAnchorEl, setMenuAnchorEl] = useState(null);
  const [launchOpen, setLaunchOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  // helpers

  const linkedProcedures = (listing?.procedureKeys ?? [])
    .map((key) => procedures.find((p) => p.key === key))
    .filter(Boolean);
  const hasProcedures = linkedProcedures.length > 0;
  const procedure = procedureKey
    ? linkedProcedures.find((p) => p.key === procedureKey)
    : (linkedProcedures.find((p) => p.key === activeKey) ??
      linkedProcedures[0]);
  const showSelector = !procedureKey && linkedProcedures.length > 1;

  const isAxisSystem =
    Boolean(procedure?.paramsDialog) &&
    (procedure?.sourceAnnotationTypes ?? []).includes("REVOLUTION_AXIS");
  // source drawn at launch, the params dialog opened on it
  const isDrawnSourceSystem =
    !isAxisSystem &&
    Boolean(procedure?.drawSourceOnLaunch) &&
    Boolean(procedure?.paramsDialog);
  // no option to pick: play / refresh run straight away
  const isDirectLaunch =
    !isAxisSystem && !isDrawnSourceSystem && Boolean(procedure?.directLaunch);
  const axisParam = getAxisParamOfProcedure(procedure);
  const listingParams = procedure?.listingParams ?? EMPTY;
  const hasListingParams = listingParams.length > 0;
  const paramValues = listing?.procedureParams?.[procedure?.key] ?? {};
  const missingRequiredParam = listingParams.some(
    (p) => p.required !== false && !paramValues[p.key]
  );

  // data - sources of the active procedure
  //  - axis system: the axes launched from this listing (association mark);
  //  - listing params: the chosen axis;
  //  - default: useListingProcedureSourceIds.

  const getSourceAnnotationIds = useListingProcedureSourceIds({
    listingId,
    baseMapId,
    enabled: hasProcedures && !isAxisSystem && !hasListingParams,
  });

  let sourceAnnotationIds = EMPTY;
  if (isAxisSystem) {
    sourceAnnotationIds = axes
      .filter((a) => getAxisSystemListingId(a, procedure.key) === listingId)
      .map((a) => a.id);
  } else if (hasListingParams) {
    const axisId = axisParam ? paramValues[axisParam.key] : null;
    sourceAnnotationIds = axisId ? [axisId] : EMPTY;
  } else if (procedure) {
    sourceAnnotationIds = getSourceAnnotationIds(procedure);
  }

  // data - live outputs (display only: the delete / relaunch re-read them
  // from Dexie at call time)

  const procedureOutputs = useProcedureOutputs({
    procedureKey: procedure?.key,
    sourceAnnotationIds,
  });
  const paintOutputs = useProcedurePaintOutputs({
    procedureKey: procedure?.key,
    sourceAnnotationIds,
  });
  const createdCount = procedureOutputs.length;
  const paintedCount = paintOutputs.length;
  const hasOutputs = createdCount + paintedCount > 0;
  const deleteS = formatDeleteOutputsTitle({
    annotations: createdCount,
    paints: paintedCount,
  });

  // handlers

  function handleSelect(key) {
    dispatch(setListingActiveProcedureKey({ listingId, procedureKey: key }));
    setMenuAnchorEl(null);
  }

  async function handleDelete() {
    if (busy) return;
    setBusy(true);
    try {
      const message = formatDeletedOutputsMessage(
        await deleteOutputs({
          procedureKey: procedure.key,
          sourceAnnotationIds,
          // explicit delete: what the procedure keeps across relaunches
          // goes too
          includeKept: true,
        })
      );
      if (message) dispatch(setToaster({ message }));
    } finally {
      setBusy(false);
    }
  }

  // Drawn-source launch with no source yet: arm the drawing of the listing
  // template that links the procedure (same link the commit reads to
  // auto-open the params dialog).
  async function armSourceDrawing() {
    // the drawn-source launch arms a 2D draw (its commit opens the dialog).
    // Read at call time: onBeforePlay may just have changed the editor.
    if (isThreedFamilyViewerKey(selectEffectiveViewerKey(store.getState()))) {
      dispatch(setToaster({ message: drawIn2dS, severity: "warning" }));
      return;
    }
    const templates = (
      await db.annotationTemplates
        .where("listingId")
        .equals(listingId)
        .toArray()
    ).filter((t) => !t.deletedAt);
    const template = templates.find((t) =>
      (t.procedureKeys ?? []).includes(procedure.key)
    );
    const activeTool = template
      ? resolveActiveToolForTemplate(template, null)
      : null;
    if (!template || !activeTool) {
      dispatch(setToaster({ message: noSourceTemplateS, severity: "warning" }));
      return;
    }
    startDrawFromTemplate(dispatch, { template, listingId, activeTool });
  }

  async function handlePlay() {
    if (busy || disabled) return;
    if (onBeforePlay) await onBeforePlay(procedure);
    if (isDrawnSourceSystem && sourceAnnotationIds.length === 0) {
      await armSourceDrawing();
      return;
    }
    if (isDrawnSourceSystem && sourceAnnotationIds.length === 1) {
      // params dialog on the existing source (replace-on-rerun)
      dispatch(
        setPendingProcedureLaunch({
          procedureKey: procedure.key,
          sourceAnnotationId: sourceAnnotationIds[0],
        })
      );
      return;
    }
    if (isDirectLaunch) {
      if (sourceAnnotationIds.length === 0) {
        dispatch(setToaster({ message: noSourceS, severity: "warning" }));
        return;
      }
      setBusy(true);
      try {
        await runReplacing({
          procedureKey: procedure.key,
          sourceAnnotationIds,
        });
      } finally {
        setBusy(false);
      }
      return;
    }
    if (!hasListingParams) {
      setLaunchOpen(true);
      return;
    }
    if (missingRequiredParam) {
      dispatch(setToaster({ message: missingParamsS, severity: "warning" }));
      return;
    }
    setBusy(true);
    try {
      await runReplacing({
        procedureKey: procedure.key,
        sourceAnnotationIds,
        procedureParams: { ...paramValues, listingId },
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleParamChange(paramKey, value) {
    await setListingProcedureParams(listingId, procedure.key, {
      [paramKey]: value,
    });
  }

  // render

  if (!hasProcedures || !procedure) return null;

  const playTitle =
    isDrawnSourceSystem && sourceAnnotationIds.length === 0
      ? drawSourceS
      : hasOutputs
        ? updateS
        : launchS;

  return (
    // white band around the tinted section
    <Box sx={{ bgcolor: "background.paper", px: 1, py: 0.75, ...sx }}>
      <RowProcedureRun
        label={procedure.label}
        hasOutputs={hasOutputs}
        busy={busy}
        playDisabled={disabled}
        playTitle={playTitle}
        deleteTitle={deleteS}
        onPlay={handlePlay}
        // per-axis delete lives in the axis launch dialog
        onDelete={isAxisSystem || disabled ? null : handleDelete}
        actions={
          showSelector ? (
            <Tooltip title={selectS}>
              <IconButton
                size="small"
                onClick={(e) => setMenuAnchorEl(e.currentTarget)}
              >
                <ExpandMore sx={{ fontSize: 18 }} />
              </IconButton>
            </Tooltip>
          ) : null
        }
      >
        {hasListingParams
          ? listingParams.map((param) =>
              param.type === "REVOLUTION_AXIS" ? (
                <FieldRevolutionAxisSelect
                  key={param.key}
                  value={paramValues[param.key] ?? ""}
                  onChange={(id) => handleParamChange(param.key, id)}
                  label={param.label}
                  disabled={busy || disabled}
                  sx={{ bgcolor: "background.paper", borderRadius: 1 }}
                />
              ) : null
            )
          : null}
      </RowProcedureRun>

      {showSelector && (
        <Menu
          anchorEl={menuAnchorEl}
          open={Boolean(menuAnchorEl)}
          onClose={() => setMenuAnchorEl(null)}
          anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
          transformOrigin={{ vertical: "top", horizontal: "right" }}
        >
          {linkedProcedures.map((p) => (
            <MenuItem
              key={p.key}
              dense
              selected={p.key === procedure.key}
              onClick={() => handleSelect(p.key)}
            >
              {p.label}
            </MenuItem>
          ))}
        </Menu>
      )}

      {launchOpen && isAxisSystem && (
        <DialogProcedureAxisLaunch
          key={procedure.key}
          open={launchOpen}
          onClose={() => setLaunchOpen(false)}
          procedure={procedure}
          listingId={listingId}
        />
      )}

      {launchOpen && !isAxisSystem && (
        <DialogProcedureLaunch
          // per-procedure instance: no dialog state carried over when the
          // active procedure changes
          key={procedure.key}
          open={launchOpen}
          onClose={() => setLaunchOpen(false)}
          procedure={procedure}
          listingId={listingId}
          baseMapId={baseMapId}
          sourceAnnotationIds={sourceAnnotationIds}
        />
      )}
    </Box>
  );
}
