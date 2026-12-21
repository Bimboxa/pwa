import { useEffect, useMemo, useState } from "react";

import { useDispatch, useSelector } from "react-redux";

import { triggerBaseMapsUpdate } from "Features/baseMaps/baseMapsSlice";
import { triggerEntitiesTableUpdate } from "Features/entities/entitiesSlice";
import { setSelectedBaseMapsListingId } from "Features/mapEditor/mapEditorSlice";
import { setSelectedItem } from "Features/selection/selectionSlice";
import {
  setBaseMapClipBoxShownIn3d,
  setBaseMapClippingIn3d,
} from "Features/threedEditor/threedEditorSlice";

import {
  Box,
  IconButton,
  InputBase,
  Paper,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from "@mui/material";
import {
  Close as CloseIcon,
  ContentCut as ContentCutIcon,
  DragIndicator as GripIcon,
  Layers as BaseMapIcon,
} from "@mui/icons-material";

import db from "App/db/db";

import useUpdateEntity from "Features/entities/hooks/useUpdateEntity";
import IconSetMainBaseMap from "Features/icons/IconSetMainBaseMap";
import useListingById from "Features/listings/hooks/useListingById";
import useReadOnlyScope from "Features/scopes/hooks/useReadOnlyScope";
import useSelectMainBaseMap from "Features/threedEditor/hooks/useSelectMainBaseMap";
import FieldNumberCompact from "Features/threedMesh/components/FieldNumberCompact";

import getBaseMapClipping3d from "Features/baseMapClipping/utils/getBaseMapClipping3d";
import syncRevolutionAxesFromVerticalBaseMapService from "Features/revolutionAxes/services/syncRevolutionAxesFromVerticalBaseMapService";

import getBaseMapTransform from "../js/getBaseMapTransform";

function round(value, decimals) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function parseNumber(text) {
  const value = parseFloat(String(text ?? "").replace(",", "."));
  return Number.isFinite(value) ? value : null;
}

// Edit toolbar of the selected base map (2D and 3D editors), where the edit
// toolbar of a selected annotation stands (see PopperEditBaseMap):
//   - its name, committed once when the field is left (blur / Enter; Escape
//     restores the stored value);
//   - its orientation in the 3D scene (horizontal / vertical);
//   - one number, committed on blur / Enter only (never per keystroke: every
//     commit moves the plane in 3D) — the altitude « Z » in metres of a
//     horizontal plane, the rotation around the vertical axis in degrees of
//     a vertical one;
//   - the « Plan de coupe » toggle (baseMap.clipping3d.enabled — same effect
//     as the switch of SectionBaseMapClipping3d);
//   - in the header, while it is not the main base map of the editor
//     (mapEditor.selectedBaseMapId): a button making it the main one, like a
//     click on its row of the base maps list.
// A photo base map is not a plane: only its name is offered.
export default function ToolbarEditBaseMap({ baseMap, onDragStart }) {
  const dispatch = useDispatch();

  // strings

  const kindS = "Fond de plan";
  const namePlaceholderS = "Nom";
  const horizontalS = "Horizontal";
  const verticalS = "Vertical";
  const altitudeS = "Z";
  const altitudeUnitS = "m";
  const rotationS = "Rotation";
  const rotationUnitS = "°";
  const clippingS = "Plan de coupe";
  const setMainS = "Définir comme fond de plan principal";

  // data

  const { isReadOnly: isReadOnlyScope } = useReadOnlyScope();
  const viewerMode = useSelector((s) => s.urlParams.viewerMode);
  const mainBaseMapId = useSelector((s) => s.mapEditor.selectedBaseMapId);
  const selectMainBaseMap = useSelectMainBaseMap();
  const updateEntity = useUpdateEntity();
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

  // helpers

  const readOnly = Boolean(isReadOnlyScope || viewerMode);
  const baseMapId = baseMap?.id;
  const transform = getBaseMapTransform(baseMap);
  const isVertical = transform.orientation === "VERTICAL";
  const isPlane = !baseMap?.isPhoto;
  const clipping = getBaseMapClipping3d(baseMap);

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

  function handleEnterBlur(e) {
    if (e.key === "Enter") e.target.blur?.();
  }

  function handleClose() {
    dispatch(setSelectedItem(null));
  }

  // render

  if (!baseMap) return null;

  const toggleSx = { textTransform: "none", py: 0.25, px: 1 };

  return (
    <Paper
      elevation={6}
      sx={{ borderRadius: 3, overflow: "hidden", minWidth: 260 }}
    >
      {/* Row 1 - identity (draggable): kind + name */}
      <Box
        onMouseDown={onDragStart}
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          px: 1.25,
          py: 0.75,
          cursor: "grab",
          userSelect: "none",
          "&:active": { cursor: "grabbing" },
        }}
      >
        <GripIcon
          fontSize="small"
          sx={{ color: "text.disabled", flexShrink: 0 }}
        />
        <BaseMapIcon
          sx={{ fontSize: 20, flexShrink: 0, color: "secondary.main" }}
        />
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography
            variant="caption"
            sx={{
              display: "block",
              color: "text.secondary",
              fontSize: "0.7rem",
              lineHeight: 1.2,
            }}
          >
            {kindS}
          </Typography>
          <InputBase
            value={name}
            placeholder={namePlaceholderS}
            readOnly={readOnly}
            onChange={(e) => setName(e.target.value)}
            onBlur={commitName}
            onKeyDown={handleNameKeyDown}
            onMouseDown={stop}
            sx={{
              width: "100%",
              "& .MuiInputBase-input": {
                p: 0,
                fontWeight: 600,
                fontSize: "0.8rem",
                textOverflow: "ellipsis",
              },
            }}
          />
        </Box>
        {baseMapId !== mainBaseMapId && (
          <Tooltip title={setMainS}>
            <IconButton
              size="small"
              onClick={handleSetMain}
              onMouseDown={stop}
              sx={{
                flexShrink: 0,
                color: "text.secondary",
                "&:hover": { bgcolor: "action.hover", color: "secondary.main" },
              }}
            >
              <IconSetMainBaseMap sx={{ fontSize: 20 }} />
            </IconButton>
          </Tooltip>
        )}
        <IconButton
          size="small"
          onClick={handleClose}
          onMouseDown={stop}
          sx={{
            flexShrink: 0,
            color: "text.disabled",
            "&:hover": { bgcolor: "action.hover", color: "text.primary" },
          }}
        >
          <CloseIcon sx={{ fontSize: 16 }} />
        </IconButton>
      </Box>

      {/* Row 2 - orientation, altitude / rotation, clipping plane */}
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
    </Paper>
  );
}
