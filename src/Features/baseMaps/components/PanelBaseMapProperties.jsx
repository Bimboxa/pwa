import { useEffect, useMemo, useState } from "react";

import { useSelector, useDispatch } from "react-redux";

import {
  selectSelectedItems,
  clearSelection,
} from "Features/selection/selectionSlice";
import { setSelectedMenuItemKey } from "Features/rightPanel/rightPanelSlice";
import {
  setSelectedViewerKey,
  setViewerReturnContext,
} from "Features/viewers/viewersSlice";
import { setSelectedMainBaseMapId } from "Features/mapEditor/mapEditorSlice";
import {
  setSelectedBaseMapId,
  setPropertiesRequestedView,
  setPrintZoneFocusedBaseMapId,
  setShowPrintZone,
  triggerBaseMapsUpdate,
} from "Features/baseMaps/baseMapsSlice";
import { triggerEntitiesTableUpdate } from "Features/entities/entitiesSlice";

import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";
import useBaseMap from "../hooks/useBaseMap";
import useListingById from "Features/listings/hooks/useListingById";
import useDeleteBaseMap from "../hooks/useDeleteBaseMap";
import useUpdateEntity from "Features/entities/hooks/useUpdateEntity";
import downloadBlob from "Features/files/utils/downloadBlob";
import addBackgroundToImage from "Features/images/utils/addBackgroundToImage";
import stringifyFileSize from "Features/files/utils/stringifyFileSize";
import db from "App/db/db";
import getBaseMapTransform, {
  DEFAULT_ORIENTATION,
} from "Features/baseMaps/js/getBaseMapTransform";
import { isThreedFamilyViewerKey } from "Features/viewers/utils/threedViewerKeys";
import { selectEffectiveViewerKey } from "Features/viewers/utils/effectiveViewerKey";

import {
  Box,
  Typography,
  IconButton,
  Menu,
  MenuItem,
  ButtonBase,
  ToggleButton,
  ToggleButtonGroup,
} from "@mui/material";
import {
  MoreVert as MoreActionsIcon,
  ArrowBack as Back,
  ChevronRight,
} from "@mui/icons-material";

import BoxFlexVStretch from "Features/layout/components/BoxFlexVStretch";
import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";
import TogglePhotoOrFlattened from "Features/photoPlans/components/TogglePhotoOrFlattened";
import DialogDeleteRessource from "Features/layout/components/DialogDeleteRessource";
import FieldTextV2 from "Features/form/components/FieldTextV2";
import FieldBaseMapOpacity from "./FieldBaseMapOpacity";
import FieldBaseMapIsBlocks from "Features/blocks/components/FieldBaseMapIsBlocks";
import SectionBaseMapClipping3d from "Features/baseMapClipping/components/SectionBaseMapClipping3d";
import FieldBaseMapIsOrthophoto from "Features/orthophotos/components/FieldBaseMapIsOrthophoto";
import FieldBaseMapBlueprintScale from "./FieldBaseMapBlueprintScale";
import PanelBaseMapPrintZone from "./PanelBaseMapPrintZone";
import CardBaseMapPrintZone from "./CardBaseMapPrintZone";
import SectionBaseMapSource from "./SectionBaseMapSource";
import FieldBaseMapVersions from "./FieldBaseMapVersions";
import SectionBaseMapsImageMode from "./SectionBaseMapsImageMode";
import PanelBaseMapPositionInMainRef from "./PanelBaseMapPositionInMainRef";
import SectionBaseMapScene3d from "Features/scene3d/components/SectionBaseMapScene3d";
import SectionBaseMapLocalScan from "Features/localScans/components/SectionBaseMapLocalScan";
import PanelBaseMapTransformInThreed from "Features/threedEditor/components/PanelBaseMapTransformInThreed";
import FieldBaseMapOpacityIn3d from "Features/threedEditor/components/FieldBaseMapOpacityIn3d";

// `isModuleRoot`: the panel is the default panel of the Fonds de plan module
// (empty selection, main base map) — no back arrow (nothing to go back to)
// and the global base maps display section at the bottom.
export default function PanelBaseMapProperties({ isModuleRoot = false }) {
  const dispatch = useDispatch();

  // strings

  const labelS = "Libellé";
  const referenceS = "Référence";
  const position3dS = "Position 3D";
  const horizontalS = "Horizontal";
  const verticalS = "Vertical";

  // data

  const selectedItems = useSelector(selectSelectedItems);
  const selectedItem = selectedItems[0];

  // The panel targets the baseMap referenced by the BASE_MAP selection item
  // (e.g. a plane clicked in the 3D viewer, which does NOT change the main
  // baseMap to avoid reloading the scene). Fallback: the main baseMap (2D
  // BASE_MAPS viewer opens this panel with an empty selection).
  const mainBaseMap = useMainBaseMap();
  const selectedBaseMap = useBaseMap({
    id: selectedItem?.type === "BASE_MAP" ? selectedItem.id : null,
  });
  const baseMap = selectedBaseMap ?? mainBaseMap;

  const baseMapListingRaw = useListingById(baseMap?.listingId);
  const baseMapListing = useMemo(() => {
    if (!baseMapListingRaw) return undefined;
    return { ...baseMapListingRaw, table: "baseMaps" };
  }, [baseMapListingRaw]);
  const viewerReturnContext = useSelector((s) => s.viewers.viewerReturnContext);
  // The effective EDITOR key, NOT the module key: both consumers below gate on
  // what is actually DISPLAYED — the opacity slider (3D scene state vs
  // `baseMap.opacity`) and the position editor (live gizmos vs 2D recalage).
  // In the Dessin module with the 3D editor toggled on (T), the module key is
  // still "MAP", which made this panel fall back to its 2D branch in 3D.
  const selectedViewerKey = useSelector(selectEffectiveViewerKey);
  const deleteBaseMap = useDeleteBaseMap();
  const updateEntity = useUpdateEntity();

  const activeVersion = baseMap?.getActiveVersion?.();
  const imageSize = baseMap?.getActiveImageSize?.();

  // state

  const [anchorEl, setAnchorEl] = useState(null);
  const menuOpen = Boolean(anchorEl);
  const [openDelete, setOpenDelete] = useState(false);
  const [view, setView] = useState("main"); // "main" | "position3d" | "printZone"

  // One-shot view request from the left panel (Position 3D section of the
  // base map detail view, #312): consume it and clear it.
  const requestedView = useSelector((s) => s.baseMaps.propertiesRequestedView);
  useEffect(() => {
    if (!requestedView) return;
    setView(requestedView);
    dispatch(setPropertiesRequestedView(null));
  }, [requestedView, dispatch]);

  // The print zone is the selection target while its sub-panel is open:
  // the image is draggable on the sheet only then (PrintZoneLayer).
  const baseMapId = baseMap?.id;
  useEffect(() => {
    dispatch(
      setPrintZoneFocusedBaseMapId(
        view === "printZone" && baseMapId ? baseMapId : null
      )
    );
  }, [view, baseMapId, dispatch]);

  // helpers

  const isThreedViewer = isThreedFamilyViewerKey(selectedViewerKey);

  const aspectRatio =
    imageSize?.width && imageSize?.height
      ? (imageSize.width / imageSize.height).toFixed(2)
      : null;
  const fileSizeS = stringifyFileSize(activeVersion?.image?.file?.size);
  // Orientation of the plane in the 3D scene (same field as the "Position
  // 3D" drill-in and the base map "…" menu).
  const orientation = baseMap
    ? (getBaseMapTransform(baseMap)?.orientation ?? DEFAULT_ORIENTATION)
    : DEFAULT_ORIENTATION;

  // handlers

  async function handleOrientationChange(value) {
    if (!baseMap?.id || !value || value === orientation) return;
    await db.baseMaps.update(baseMap.id, { orientation: value });
    dispatch(triggerBaseMapsUpdate());
  }

  function handleBack() {
    // Back from baseMap properties empties the selection: the module's
    // default panel. If we drilled in from another viewer (e.g. "Voir le
    // détail"), also restore that viewer — and land on ITS default panel.
    dispatch(clearSelection());
    dispatch(setSelectedMenuItemKey("SELECTION_PROPERTIES"));
    if (viewerReturnContext?.fromViewer) {
      dispatch(setSelectedViewerKey(viewerReturnContext.fromViewer));
      dispatch(setViewerReturnContext(null));
    }
  }

  function handleMenuClick(event) {
    event.stopPropagation();
    setAnchorEl(event.currentTarget);
  }

  function handleMenuClose() {
    setAnchorEl(null);
  }

  function handleDelete() {
    setAnchorEl(null);
    setOpenDelete(true);
  }

  async function handleDownloadImage() {
    setAnchorEl(null);
    const imageUrl = baseMap.getUrl();
    if (!imageUrl) return;
    const processedImageFile = await addBackgroundToImage(imageUrl, "#FFFFFF");
    if (processedImageFile) downloadBlob(processedImageFile, baseMap.name);
  }

  // handlers - baseMap name / reference (changeOnBlur fields)

  async function handleNameChange(value) {
    if (!baseMap?.id) return;
    const name = value ?? "";
    if (name === (baseMap.name || "")) return;
    if (baseMap.isDetail || baseMap.isBlocksBaseMap) {
      // Detail / blocks baseMaps have no listing (listingId null):
      // useUpdateEntity would fall back to the SELECTED listing and write the
      // wrong table.
      await db.baseMaps.update(baseMap.id, { name });
      dispatch(triggerEntitiesTableUpdate("baseMaps"));
    } else {
      await updateEntity(baseMap.id, { name }, { listing: baseMapListing });
    }
  }

  async function handleDetailRefChange(value) {
    if (!baseMap?.id) return;
    const detailRef = (value ?? "").trim() || null;
    if (detailRef === (baseMap.detailRef || null)) return;
    // Direct write: works for any baseMap, listing-less details included.
    await db.baseMaps.update(baseMap.id, { detailRef });
    dispatch(triggerEntitiesTableUpdate("baseMaps"));
  }

  // render

  if (!baseMap) return null;

  if (view === "printZone") {
    return (
      <PanelBaseMapPrintZone baseMap={baseMap} onBack={() => setView("main")} />
    );
  }

  if (view === "position3d") {
    // In the 3D viewer, position editing happens live in the scene (transform
    // sections + gizmos); in the 2D editors it goes through the calibration /
    // recalage flow.
    if (isThreedViewer) {
      return (
        <PanelBaseMapTransformInThreed
          baseMap={baseMap}
          onBack={() => setView("main")}
        />
      );
    }
    return (
      <PanelBaseMapPositionInMainRef
        baseMap={baseMap}
        onBack={() => setView("main")}
      />
    );
  }

  const infoParts = [];
  if (aspectRatio) infoParts.push(`r:${aspectRatio}`);
  if (fileSizeS) infoParts.push(fileSizeS);

  return (
    <BoxFlexVStretch>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          p: 0.5,
          pl: 1,
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center" }}>
          {!isModuleRoot && (
            <IconButton onClick={handleBack}>
              <Back />
            </IconButton>
          )}
          <Box sx={{ ml: 1 }}>
            <Typography variant="caption" color="text.secondary">
              Fond de plan
            </Typography>
            <Typography variant="body2" sx={{ fontWeight: "bold" }}>
              {baseMap.name || "Fond de plan"}
            </Typography>
            {infoParts.length > 0 && (
              <Typography variant="caption" color="text.secondary">
                {infoParts.join(" — ")}
              </Typography>
            )}
          </Box>
        </Box>

        <IconButton onClick={handleMenuClick}>
          <MoreActionsIcon />
        </IconButton>
      </Box>

      <BoxFlexVStretch sx={{ overflow: "auto", gap: 1, p: 1.5 }}>
        {/* Photo <-> mise à plat quick switch (photoPlans) — self-hiding. */}
        <TogglePhotoOrFlattened baseMap={baseMap} />
        {/* "Source : <pdf>" → RESOURCES panel (PDF base maps, self-hiding) */}
        <SectionBaseMapSource baseMap={baseMap} />
        {/* Same "label | field" white sections as the annotation template
            panel. The version label is edited in the version's own panel
            (click a row of the Versions list). */}
        <FieldTextV2
          label={labelS}
          value={baseMap.name || ""}
          onChange={handleNameChange}
          options={{ showAsField: true, changeOnBlur: true, hideMic: true }}
        />
        <FieldTextV2
          label={referenceS}
          value={baseMap.detailRef || ""}
          onChange={handleDetailRefChange}
          options={{
            showAsField: true,
            changeOnBlur: true,
            hideMic: true,
            placeholder: "1, A, ...",
          }}
        />
        {/* "1 : xx" scale of PDF-derived base maps (self-hiding) */}
        <FieldBaseMapBlueprintScale baseMap={baseMap} />
        {/* Print zone: sheet format / orientation / 1:N over the image —
            dedicated sub-panel (not for photos) */}
        <CardBaseMapPrintZone
          baseMap={baseMap}
          onSeeMore={() => {
            dispatch(setShowPrintZone(true));
            setView("printZone");
          }}
        />

        <WhiteSectionGeneric>
          {/* In the 3D viewer, the slider/eye drive the 3D scene display
              (session-only), not baseMap.opacity (DB / 2D display). */}
          {isThreedViewer ? (
            <FieldBaseMapOpacityIn3d baseMap={baseMap} />
          ) : (
            <FieldBaseMapOpacity baseMap={baseMap} />
          )}
        </WhiteSectionGeneric>

        {baseMap?.scene3d && <SectionBaseMapScene3d baseMap={baseMap} />}

        {baseMap?.localScan && <SectionBaseMapLocalScan baseMap={baseMap} />}

        <WhiteSectionGeneric>
          {/* "Position 3D" drill-in, with the plane orientation toggle
              inline (HORIZONTAL = floor, VERTICAL = wall — same field as
              the drill-in's "Orientation du plan"; not for photos). */}
          <ButtonBase
            component="div"
            onClick={() => setView("position3d")}
            sx={{
              width: 1,
              p: 1,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 1,
              borderRadius: 1,
            }}
          >
            <Typography variant="body2" sx={{ flex: 1, textAlign: "left" }}>
              {position3dS}
            </Typography>
            {!baseMap.isPhoto && (
              <ToggleButtonGroup
                exclusive
                size="small"
                value={orientation}
                onClick={(e) => e.stopPropagation()}
                onChange={(_e, v) => handleOrientationChange(v)}
              >
                <ToggleButton
                  value="HORIZONTAL"
                  sx={{ textTransform: "none", py: 0, px: 1 }}
                >
                  {horizontalS}
                </ToggleButton>
                <ToggleButton
                  value="VERTICAL"
                  sx={{ textTransform: "none", py: 0, px: 1 }}
                >
                  {verticalS}
                </ToggleButton>
              </ToggleButtonGroup>
            )}
            <ChevronRight color="action" />
          </ButtonBase>
        </WhiteSectionGeneric>

        {/* Clipping plane of the 3D scene + section vectorization
            (Features/baseMapClipping) */}
        {isThreedViewer && <SectionBaseMapClipping3d baseMap={baseMap} />}

        {/* Blocks base map (Features/blocks): the page defines blocks */}
        <FieldBaseMapIsBlocks baseMap={baseMap} />

        {/* Orthomosaic (Features/orthophotos): unit orthophotos + stations */}
        <FieldBaseMapIsOrthophoto baseMap={baseMap} />

        <FieldBaseMapVersions baseMap={baseMap} />

        {isModuleRoot && <SectionBaseMapsImageMode />}
      </BoxFlexVStretch>

      <Menu open={menuOpen} anchorEl={anchorEl} onClose={handleMenuClose}>
        <MenuItem onClick={handleDownloadImage}>Télécharger l'image</MenuItem>
        <MenuItem onClick={handleDelete}>Supprimer</MenuItem>
      </Menu>

      <DialogDeleteRessource
        open={openDelete}
        onClose={() => setOpenDelete(false)}
        onConfirmAsync={async () => {
          // Full cascade (versions, annotations, points, scan data).
          await deleteBaseMap({ id: baseMap.id });
          dispatch(clearSelection());
          dispatch(setSelectedBaseMapId(null));
          // Only reset the main baseMap when it is the one being deleted —
          // deleting another baseMap must not reload the scene.
          if (baseMap.id === mainBaseMap?.id) {
            dispatch(setSelectedMainBaseMapId(null));
          }
          setOpenDelete(false);
        }}
      />
    </BoxFlexVStretch>
  );
}
