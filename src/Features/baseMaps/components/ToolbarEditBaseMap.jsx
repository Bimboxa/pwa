import { useEffect, useMemo, useState } from "react";

import { useDispatch, useSelector } from "react-redux";

import { setSelectedVersionId } from "Features/baseMapEditor/baseMapEditorSlice";
import {
  setPrintZoneFocusedBaseMapId,
  setPropertiesRequestedView,
  setShowPrintZone,
  triggerBaseMapsUpdate,
} from "Features/baseMaps/baseMapsSlice";
import { triggerEntitiesTableUpdate } from "Features/entities/entitiesSlice";
import {
  setSelectedBaseMapsListingId,
  setSelectedMainBaseMapId,
} from "Features/mapEditor/mapEditorSlice";
import { setSelectedItem } from "Features/selection/selectionSlice";
import {
  setBaseMapClipBoxShownIn3d,
  setBaseMapClippingIn3d,
} from "Features/threedEditor/threedEditorSlice";
import { selectEffectiveViewerKey } from "Features/viewers/utils/effectiveViewerKey";

import {
  Box,
  Button,
  InputBase,
  Paper,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
} from "@mui/material";
import {
  ContentCut as ContentCutIcon,
  DeleteOutline as DeleteIcon,
  DragIndicator as GripIcon,
  Print as PrintIcon,
} from "@mui/icons-material";

import db from "App/db/db";

import useAnnotationsCountByBaseMapId from "Features/annotations/hooks/useAnnotationsCountByBaseMapId";
import useUpdateEntity from "Features/entities/hooks/useUpdateEntity";
import IconSetMainBaseMap from "Features/icons/IconSetMainBaseMap";
import DialogDeleteRessource from "Features/layout/components/DialogDeleteRessource";
import useListingById from "Features/listings/hooks/useListingById";
import useReadOnlyScope from "Features/scopes/hooks/useReadOnlyScope";
import useSelectMainBaseMap from "Features/threedEditor/hooks/useSelectMainBaseMap";
import FieldNumberCompact from "Features/threedMesh/components/FieldNumberCompact";
import { isThreedFamilyViewerKey } from "Features/viewers/utils/threedViewerKeys";

import getBaseMapClipping3d from "Features/baseMapClipping/utils/getBaseMapClipping3d";
import syncRevolutionAxesFromVerticalBaseMapService from "Features/revolutionAxes/services/syncRevolutionAxesFromVerticalBaseMapService";

import useBaseMapRowToggles from "../hooks/useBaseMapRowToggles";
import useBaseMapScaleEditor from "../hooks/useBaseMapScaleEditor";
import useDeleteBaseMap, {
  countBaseMapAnnotations,
} from "../hooks/useDeleteBaseMap";
import getBaseMapTransform from "../js/getBaseMapTransform";
import BandBaseMapChips from "./BandBaseMapChips";
import ChipsBaseMapControls from "./ChipsBaseMapControls";

function round(value, decimals) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function parseNumber(text) {
  const value = parseFloat(String(text ?? "").replace(",", "."));
  return Number.isFinite(value) ? value : null;
}

// Edit toolbar of the selected base map (2D and 3D editors), where the edit
// toolbar of a selected annotation stands (see PopperEditBaseMap). Top to
// bottom, from « which one » to « what about it »:
//   - the base maps band (BandBaseMapChips): every base map as a chip, to
//     select another one without making it the main base map of the editor;
//   - the base map itself, styled like its row of the base maps list
//     (RowBaseMapInList: dark while it is the main base map of the editor,
//     mapEditor.selectedBaseMapId): its name — editable here, committed once
//     when the field is left (blur / Enter; Escape restores the stored
//     value) — then the display controls of that row (ChipsBaseMapControls,
//     same state: useBaseMapRowToggles; the annotations count is the one
//     the list shows, popperMapListings.baseMapsListCountByBaseMapId). No
//     close button: a click in the void clears the selection;
//   - scale and position: its « 1 : N » scale (useBaseMapScaleEditor:
//     editing it recalibrates the base map, committed on blur / Enter), then
//     its orientation in the 3D scene (horizontal / vertical), one
//     number committed on blur / Enter only (never per keystroke: every
//     commit moves the plane in 3D) — the altitude « Z » in metres of a
//     horizontal plane, the rotation around the vertical axis in degrees of
//     a vertical one — and the « Plan de coupe » toggle
//     (baseMap.clipping3d.enabled — same effect as the switch of
//     SectionBaseMapClipping3d);
//   - at the very bottom, the actions on the base map itself: on the left,
//     while it is not the main base map, make it the main one (like a click
//     on its row of the list); while it IS the main one, in the 2D editors
//     only, « Zone d'impression » selects its print zone (like a click on
//     the sheet frame: ToolbarEditPrintZone takes over) and turns the
//     « Taille impression » view on if it was off; on the right, delete it
//     (confirmed, same cascade as the « … » menu of the Fonds de plan
//     module).
// A photo base map is not a plane: no position row.
export default function ToolbarEditBaseMap({ baseMap, onDragStart }) {
  const dispatch = useDispatch();

  // strings

  const namePlaceholderS = "Nom";
  const horizontalS = "Horizontal";
  const verticalS = "Vertical";
  const altitudeS = "Z";
  const altitudeUnitS = "m";
  const rotationS = "Rotation";
  const rotationUnitS = "°";
  const scaleS = "1 :";
  const scaleHintS =
    "Échelle du fond de plan. La modifier recalibre le fond de plan (et les quantités mesurées dessus)";
  const clippingS = "Plan de coupe";
  const setMainS = "Dessiner sur ce fond de plan";
  const printZoneS = "Zone d'impression";
  const printZoneHintS =
    "Sélectionner la zone d'impression : format, échelle, position du fond de plan dans la feuille";
  const deleteS = "Supprimer le fond de plan";
  const deleteShortS = "Supprimer";

  // data

  const { isReadOnly: isReadOnlyScope } = useReadOnlyScope();
  const viewerMode = useSelector((s) => s.urlParams.viewerMode);
  const mainBaseMapId = useSelector((s) => s.mapEditor.selectedBaseMapId);
  const activeViewerKey = useSelector(selectEffectiveViewerKey);
  const showPrintZone = useSelector((s) => s.baseMaps.showPrintZone);
  const listCountByBaseMapId = useSelector(
    (s) => s.popperMapListings.baseMapsListCountByBaseMapId
  );
  const selectMainBaseMap = useSelectMainBaseMap();
  const updateEntity = useUpdateEntity();
  const deleteBaseMap = useDeleteBaseMap();
  const { getRowToggles } = useBaseMapRowToggles();
  const scaleEditor = useBaseMapScaleEditor(baseMap);
  const annotationsCountByBaseMapId = useAnnotationsCountByBaseMapId({
    allFamilies: Boolean(baseMap?.isBlocksBaseMap),
  });
  const listingRaw = useListingById(baseMap?.listingId);
  const listing = useMemo(
    () => (listingRaw ? { ...listingRaw, table: "baseMaps" } : undefined),
    [listingRaw]
  );

  // state

  const storedName = baseMap?.name ?? "";
  const [name, setName] = useState(storedName);

  useEffect(() => {
    setName(storedName);
  }, [baseMap?.id, storedName]);

  const [openDelete, setOpenDelete] = useState(false);
  const [deleteAnnotationsCount, setDeleteAnnotationsCount] = useState(0);

  // helpers

  const readOnly = Boolean(isReadOnlyScope || viewerMode);
  const baseMapId = baseMap?.id;
  const isMain = baseMapId === mainBaseMapId;
  const transform = getBaseMapTransform(baseMap);
  const isVertical = transform.orientation === "VERTICAL";
  const isPlane = !baseMap?.isPhoto;
  const clipping = getBaseMapClipping3d(baseMap);
  // The sheet is only drawn for the main base map of the 2D editors.
  const canSelectPrintZone =
    isMain &&
    isPlane &&
    !isThreedFamilyViewerKey(activeViewerKey) &&
    Boolean(baseMap?.getPrintZone?.());

  // Same number as the count pill of its row of the base maps list.
  const annotationsCount = listCountByBaseMapId
    ? (listCountByBaseMapId[baseMapId] ?? 0)
    : (annotationsCountByBaseMapId[baseMapId] ?? 0);
  const toggles = baseMap ? getRowToggles(baseMap, annotationsCount) : null;
  const deleteMessage =
    deleteAnnotationsCount > 0
      ? `${deleteAnnotationsCount} annotation(s) sont dessinées sur ce fond de plan et seront également supprimées.`
      : undefined;

  const stop = (e) => e.stopPropagation();

  async function refreshPlacement() {
    dispatch(triggerBaseMapsUpdate());
    await syncRevolutionAxesFromVerticalBaseMapService({ baseMapId, dispatch });
  }

  // handlers

  async function commitName() {
    const next = name.trim();
    if (!next || next === storedName) {
      setName(storedName);
      return;
    }
    if (baseMap.isDetail || baseMap.isBlocksBaseMap || !listing) {
      // No listing (detail / blocks base maps): useUpdateEntity would fall
      // back to the SELECTED listing and write the wrong table.
      await db.baseMaps.update(baseMapId, { name: next });
      dispatch(triggerEntitiesTableUpdate("baseMaps"));
    } else {
      await updateEntity(baseMapId, { name: next }, { listing });
    }
    dispatch(triggerBaseMapsUpdate());
  }

  function handleNameKeyDown(e) {
    // Keep the typed keys away from the editor hotkeys (Delete, tools…).
    e.stopPropagation();
    if (e.key === "Enter") {
      e.currentTarget.blur();
    } else if (e.key === "Escape") {
      setName(storedName);
      // Blur after the state is restored, so the blur commits nothing.
      const input = e.currentTarget;
      setTimeout(() => input.blur(), 0);
    }
  }

  async function handleOrientationChange(_e, value) {
    if (!value || value === transform.orientation) return;
    await db.baseMaps.update(baseMapId, { orientation: value });
    await refreshPlacement();
  }

  async function handleAltitudeCommit(text) {
    const y = parseNumber(text);
    if (y === null || y === round(transform.position.y, 3)) return;
    await db.baseMaps.update(baseMapId, {
      position: { ...transform.position, y },
    });
    await refreshPlacement();
  }

  async function handleAngleCommit(text) {
    const angleDeg = parseNumber(text);
    if (angleDeg === null || angleDeg === round(transform.angleDeg, 1)) return;
    await db.baseMaps.update(baseMapId, { angleDeg });
    await refreshPlacement();
  }

  // Same effect as the title switch of SectionBaseMapClipping3d: enabling
  // arms the cut right away, disabling drops it and its box.
  async function handleClippingToggle() {
    const on = !clipping.enabled;
    await db.baseMaps.update(baseMapId, {
      clipping3d: { ...clipping, enabled: on },
    });
    dispatch(triggerEntitiesTableUpdate("baseMaps"));
    dispatch(triggerBaseMapsUpdate());
    dispatch(setBaseMapClippingIn3d({ baseMapId, on }));
    if (!on) {
      dispatch(setBaseMapClipBoxShownIn3d({ baseMapId, shown: false }));
    }
  }

  function handleSetMain() {
    selectMainBaseMap(baseMapId);
    // Kept in sync like the base maps list: base map creation and the url
    // params still read selectedBaseMapsListingId.
    if (baseMap.listingId) {
      dispatch(setSelectedBaseMapsListingId(baseMap.listingId));
    }
  }

  // Same as a click on the sheet frame (MainMapEditorV3
  // handlePrintZoneSelect); the sheet must be on screen to be edited.
  function handleSelectPrintZone() {
    if (!showPrintZone) dispatch(setShowPrintZone(true));
    dispatch(setPrintZoneFocusedBaseMapId(baseMapId));
    dispatch(setPropertiesRequestedView("printZone"));
  }

  async function handleDelete() {
    setDeleteAnnotationsCount(await countBaseMapAnnotations(baseMapId));
    setOpenDelete(true);
  }

  async function handleConfirmDelete() {
    setOpenDelete(false);
    await deleteBaseMap(baseMap);
    // Same as the « … » menu of the Fonds de plan module.
    if (isMain) {
      dispatch(setSelectedMainBaseMapId(null));
      dispatch(setSelectedVersionId(null));
    }
    dispatch(setSelectedItem(null));
  }

  function handleEnterBlur(e) {
    if (e.key === "Enter") e.target.blur?.();
  }

  // render

  if (!baseMap) return null;

  const toggleSx = { textTransform: "none", py: 0.25, px: 1 };
  const actionSx = {
    textTransform: "none",
    whiteSpace: "nowrap",
    color: "text.secondary",
  };

  return (
    <Paper
      elevation={6}
      // Fixed width: the chips of the band stay under the cursor from one
      // base map to the next.
      sx={{
        borderRadius: 3,
        overflow: "hidden",
        width: 440,
        maxWidth: "calc(100vw - 32px)",
      }}
    >
      {/* Band - the base maps, to select another one */}
      <BandBaseMapChips selectedBaseMapId={baseMapId} />

      {/* Row 1 - the base map (draggable), styled like its row of the base
          maps list: dark while it is the main base map of the editor; the
          name (editable here), then the display controls of that row */}
      <Box
        onMouseDown={onDragStart}
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 0.75,
          pl: 0.25,
          pr: 1,
          // fixed height: the same row whatever the controls it carries
          height: 36,
          borderLeft: "3px solid",
          borderLeftColor: isMain ? "secondary.main" : "transparent",
          bgcolor: isMain ? "#252525" : "transparent",
          cursor: "grab",
          userSelect: "none",
          "&:active": { cursor: "grabbing" },
        }}
      >
        <GripIcon
          sx={{
            fontSize: 16,
            flexShrink: 0,
            color: isMain ? "grey.500" : "panel.textLight",
          }}
        />
        <InputBase
          value={name}
          placeholder={namePlaceholderS}
          readOnly={readOnly}
          onChange={(e) => setName(e.target.value)}
          onBlur={commitName}
          onKeyDown={handleNameKeyDown}
          onMouseDown={stop}
          sx={{
            flex: 1,
            minWidth: 0,
            "& .MuiInputBase-input": {
              p: 0,
              fontSize: (theme) => theme.typography.body2.fontSize,
              fontWeight: isMain ? 700 : 400,
              color: isMain ? "#ffffff" : "panel.textPrimary",
              textOverflow: "ellipsis",
            },
          }}
        />
        <Box
          onMouseDown={stop}
          sx={{ display: "flex", alignItems: "center", gap: 0.75 }}
        >
          <ChipsBaseMapControls
            dark={isMain}
            scanButton={toggles.scanButton}
            annotationsBadge={toggles.annotationsBadge}
            clipBoxButton={toggles.clipBoxButton}
            clipButton={toggles.clipButton}
            vectorButton={toggles.vectorButton}
            imageEye={toggles.imageEye}
          />
        </Box>
      </Box>

      {/* Row 2 - position: orientation, altitude / rotation, clipping
          plane */}
      {isPlane && (
        <Box
          onKeyDown={handleEnterBlur}
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 0.5,
            px: 0.75,
            py: 0.5,
            borderTop: "1px solid",
            borderColor: "divider",
          }}
        >
          {scaleEditor.available && (
            <Tooltip title={scaleHintS}>
              <Box>
                <FieldNumberCompact
                  label={scaleS}
                  value={scaleEditor.valueS}
                  disabled={readOnly}
                  onCommitText={scaleEditor.commitText}
                />
              </Box>
            </Tooltip>
          )}

          <ToggleButtonGroup
            exclusive
            size="small"
            value={transform.orientation}
            disabled={readOnly}
            onChange={handleOrientationChange}
          >
            <ToggleButton value="HORIZONTAL" sx={toggleSx}>
              {horizontalS}
            </ToggleButton>
            <ToggleButton value="VERTICAL" sx={toggleSx}>
              {verticalS}
            </ToggleButton>
          </ToggleButtonGroup>

          {isVertical ? (
            <FieldNumberCompact
              key="angle"
              label={rotationS}
              value={round(transform.angleDeg, 1)}
              unit={rotationUnitS}
              disabled={readOnly}
              onCommitText={handleAngleCommit}
            />
          ) : (
            <FieldNumberCompact
              key="altitude"
              label={altitudeS}
              value={round(transform.position.y, 3)}
              unit={altitudeUnitS}
              disabled={readOnly}
              onCommitText={handleAltitudeCommit}
            />
          )}

          <Box sx={{ flexGrow: 1 }} />

          <Tooltip title={clippingS}>
            <ToggleButton
              value="clipping"
              size="small"
              selected={clipping.enabled}
              disabled={readOnly}
              onChange={handleClippingToggle}
              sx={{ p: 0.5, flexShrink: 0 }}
            >
              <ContentCutIcon sx={{ fontSize: 18 }} />
            </ToggleButton>
          </Tooltip>
        </Box>
      )}

      {/* Bottom - actions on the base map itself: make it the main one
          (left, while it is not), delete it (right) */}
      {(!isMain || !readOnly || canSelectPrintZone) && (
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            px: 0.75,
            py: 0.25,
            borderTop: "1px solid",
            borderColor: "divider",
          }}
        >
          {!isMain && (
            <Button
              size="small"
              startIcon={<IconSetMainBaseMap sx={{ fontSize: 18 }} />}
              onClick={handleSetMain}
              sx={{
                ...actionSx,
                "&:hover": { bgcolor: "action.hover", color: "secondary.main" },
              }}
            >
              {setMainS}
            </Button>
          )}
          {canSelectPrintZone && (
            <Tooltip title={printZoneHintS}>
              <Button
                size="small"
                startIcon={<PrintIcon sx={{ fontSize: 16 }} />}
                onClick={handleSelectPrintZone}
                sx={{
                  ...actionSx,
                  "&:hover": {
                    bgcolor: "action.hover",
                    color: "secondary.main",
                  },
                }}
              >
                {printZoneS}
              </Button>
            </Tooltip>
          )}
          <Box sx={{ flexGrow: 1 }} />
          {!readOnly && (
            <Tooltip title={deleteS}>
              <Button
                size="small"
                startIcon={<DeleteIcon sx={{ fontSize: 16 }} />}
                onClick={handleDelete}
                sx={{
                  ...actionSx,
                  "&:hover": { bgcolor: "action.hover", color: "error.main" },
                }}
              >
                {deleteShortS}
              </Button>
            </Tooltip>
          )}
        </Box>
      )}

      <DialogDeleteRessource
        open={openDelete}
        onClose={() => setOpenDelete(false)}
        onConfirmAsync={handleConfirmDelete}
        message={deleteMessage}
      />
    </Paper>
  );
}
