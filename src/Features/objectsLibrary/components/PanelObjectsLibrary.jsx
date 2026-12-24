import { useMemo, useState } from "react";
import { useDispatch, useSelector } from "react-redux";

import { setSelectedMenuItemKey } from "Features/rightPanel/rightPanelSlice";
import { setToaster } from "Features/layout/layoutSlice";

import {
  Box,
  Typography,
  IconButton,
  TextField,
  InputAdornment,
  ToggleButtonGroup,
  ToggleButton,
  Tooltip,
  CircularProgress,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import {
  Close,
  Category,
  Search,
  Bolt,
  Add,
  GridViewRounded,
  ViewListRounded,
} from "@mui/icons-material";

import BoxFlexVStretch from "Features/layout/components/BoxFlexVStretch";

import useObjectsLibrary from "../hooks/useObjectsLibrary";
import usePlaceObjectFromLibrary from "../hooks/usePlaceObjectFromLibrary";
import useObjectsTargetListings from "../hooks/useObjectsTargetListings";
import useUserObjects3d from "../hooks/useUserObjects3d";
import GridObjects from "./GridObjects";
import ListObjects from "./ListObjects";
import DialogAddObject3D from "./DialogAddObject3D";
import SelectorListingForObjects from "./SelectorListingForObjects";
import DialogObjectAlreadyExists from "./DialogObjectAlreadyExists";
import findObjectTemplateInListing from "../services/findObjectTemplateInListing";
import { deleteUserObject3d } from "../services/userObjects3dDb";

// « Bibliothèque 3D »: the 3D objects (.glb) of the org library, preceded by
// the models the user added on this device (« + » button). Pick a target
// listing, click an object, then click on the plan / in the 3D scene to place it.
export default function PanelObjectsLibrary() {
  const dispatch = useDispatch();

  // strings

  const titleS = "Bibliothèque 3D";
  const subtitleS = "Objets 3D à positionner";
  const searchS = "Rechercher un objet…";
  const emptyS = "Aucun objet 3D dans la bibliothèque.";
  const noMatchS = "Aucun objet trouvé.";
  const hintS = "Cliquez sur un objet pour le positionner.";
  const addS = "Ajouter un modèle 3D (.glb)";
  const noTargetS = "Sélectionnez d'abord une liste de destination.";

  // data

  const { objects: orgObjects, loading } = useObjectsLibrary();
  const userObjects = useUserObjects3d();
  const place = usePlaceObjectFromLibrary();
  const candidateListings = useObjectsTargetListings();
  const selectedListingId = useSelector((s) => s.listings.selectedListingId);

  // state

  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState("grid");
  const [openAdd, setOpenAdd] = useState(false);
  const [targetListingId, setTargetListingId] = useState(selectedListingId);
  // { object, existingTemplate, listingName, listingId } when the target listing
  // already holds a template for this model (modelIdMaster match).
  const [existsDialog, setExistsDialog] = useState(null);

  // helpers

  const objects = useMemo(
    () => [...userObjects, ...orgObjects],
    [userObjects, orgObjects]
  );

  // A valid target must be one of the candidate listings (the scope's listings
  // that can hold annotations).
  const hasValidTarget = candidateListings.some(
    (l) => l.id === targetListingId
  );

  const filteredObjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return objects;
    return objects.filter(
      (o) =>
        o.label?.toLowerCase().includes(q) ||
        o.labelVariant?.toLowerCase().includes(q) ||
        o.description?.toLowerCase().includes(q) ||
        o.category?.toLowerCase().includes(q)
    );
  }, [objects, search]);

  // handlers

  function handleClose() {
    dispatch(setSelectedMenuItemKey(null));
  }

  // Click on a card: arm the placement of the object. Requires a target listing
  // first. If the listing already holds a template for this model
  // (modelIdMaster match), ask create-new vs reuse-existing.
  async function handlePlace(object) {
    if (!hasValidTarget) {
      dispatch(setToaster({ message: noTargetS, severity: "warning" }));
      return;
    }
    const existingTemplate = await findObjectTemplateInListing(
      targetListingId,
      object.modelIdMaster
    );
    if (existingTemplate) {
      const listingName =
        candidateListings.find((l) => l.id === targetListingId)?.name ?? "";
      setExistsDialog({
        object,
        existingTemplate,
        listingName,
        listingId: targetListingId,
      });
      return;
    }
    place({ object, listingId: targetListingId });
  }

  function handleDelete(object) {
    deleteUserObject3d(object.id);
  }

  function handleCreateNewModel() {
    const d = existsDialog;
    setExistsDialog(null);
    if (d?.object) place({ object: d.object, listingId: d.listingId });
  }

  function handleUseExistingModel() {
    const d = existsDialog;
    setExistsDialog(null);
    if (d?.object && d?.existingTemplate) {
      place({
        object: d.object,
        existingTemplate: d.existingTemplate,
        listingId: d.listingId,
      });
    }
  }

  // render

  return (
    <BoxFlexVStretch>
      {/* header */}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1.5,
          p: 1.5,
          borderBottom: (theme) => `1px solid ${theme.palette.divider}`,
        }}
      >
        <Box
          sx={{
            width: 36,
            height: 36,
            borderRadius: 1.5,
            bgcolor: "secondary.main",
            color: "common.white",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Category fontSize="small" />
        </Box>
        <Box sx={{ flexGrow: 1, minWidth: 0 }}>
          <Typography
            variant="subtitle1"
            sx={{ fontWeight: "bold", lineHeight: 1.2 }}
          >
            {titleS}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {subtitleS}
          </Typography>
        </Box>
        <IconButton size="small" onClick={handleClose}>
          <Close />
        </IconButton>
      </Box>

      {/* white content surface: search + objects + footer */}
      <Box
        sx={{
          flexGrow: 1,
          minHeight: 0,
          display: "flex",
          flexDirection: "column",
          bgcolor: "white",
        }}
      >
        {/* search + view toggle + add a model */}
        <Box sx={{ display: "flex", gap: 1, p: 1.5, pb: 1 }}>
          <TextField
            size="small"
            fullWidth
            placeholder={searchS}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <Search fontSize="small" />
                </InputAdornment>
              ),
            }}
          />
          <ToggleButtonGroup
            size="small"
            exclusive
            value={viewMode}
            onChange={(e, v) => v && setViewMode(v)}
          >
            <ToggleButton value="grid">
              <GridViewRounded fontSize="small" />
            </ToggleButton>
            <ToggleButton value="list">
              <ViewListRounded fontSize="small" />
            </ToggleButton>
          </ToggleButtonGroup>
          <Tooltip title={addS}>
            <IconButton
              color="primary"
              onClick={() => setOpenAdd(true)}
              sx={{
                borderRadius: 1,
                border: (theme) => `1px solid ${theme.palette.divider}`,
              }}
            >
              <Add fontSize="small" />
            </IconButton>
          </Tooltip>
        </Box>

        <Box
          sx={{ flexGrow: 1, minHeight: 0, overflowY: "auto", px: 1.5, pb: 1 }}
        >
          {loading ? (
            <Box sx={{ display: "flex", justifyContent: "center", p: 4 }}>
              <CircularProgress size={28} />
            </Box>
          ) : filteredObjects.length === 0 ? (
            <Typography
              variant="body2"
              color="text.secondary"
              sx={{ textAlign: "center", p: 4 }}
            >
              {objects.length === 0 ? emptyS : noMatchS}
            </Typography>
          ) : viewMode === "grid" ? (
            <GridObjects
              objects={filteredObjects}
              onPlace={handlePlace}
              onDelete={handleDelete}
            />
          ) : (
            <ListObjects
              objects={filteredObjects}
              onPlace={handlePlace}
              onDelete={handleDelete}
            />
          )}
        </Box>

        {/* footer: target listing selector + hint. When no valid target listing
            is selected, a warning band draws attention to the selector. */}
        <Box
          sx={{
            p: 1.5,
            borderTop: (theme) =>
              `1px solid ${
                hasValidTarget
                  ? theme.palette.divider
                  : theme.palette.warning.main
              }`,
            bgcolor: (theme) =>
              hasValidTarget
                ? "transparent"
                : alpha(theme.palette.warning.main, 0.12),
            transition: "background-color 0.2s",
          }}
        >
          <SelectorListingForObjects
            value={targetListingId}
            onChange={setTargetListingId}
          />
          <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, mt: 1 }}>
            <Bolt
              fontSize="small"
              sx={{ color: hasValidTarget ? "text.disabled" : "warning.main" }}
            />
            <Typography
              variant="caption"
              color={hasValidTarget ? "text.secondary" : "warning.main"}
            >
              {hasValidTarget ? hintS : noTargetS}
            </Typography>
          </Box>
        </Box>
      </Box>

      <DialogAddObject3D open={openAdd} onClose={() => setOpenAdd(false)} />

      <DialogObjectAlreadyExists
        open={Boolean(existsDialog)}
        object={existsDialog?.object}
        existingTemplate={existsDialog?.existingTemplate}
        listingName={existsDialog?.listingName}
        onClose={() => setExistsDialog(null)}
        onCreateNew={handleCreateNewModel}
        onUseExisting={handleUseExistingModel}
      />
    </BoxFlexVStretch>
  );
}
