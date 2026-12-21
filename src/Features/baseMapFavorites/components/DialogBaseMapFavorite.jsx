import { useState } from "react";

import { useDispatch } from "react-redux";

import { setToaster } from "Features/layout/layoutSlice";

import { Box, Button, TextField, Typography } from "@mui/material";

import DialogGeneric from "Features/layout/components/DialogGeneric";
import BoxFlexVStretch from "Features/layout/components/BoxFlexVStretch";
import ButtonInPanelV2 from "Features/layout/components/ButtonInPanelV2";

import saveBaseMapFavoriteService from "../services/saveBaseMapFavoriteService";
import { deleteBaseMapFavorite } from "../services/baseMapFavoritesDb";

// Dialog of the heart command (commandsToolbar — FAVORITE_BASE_MAP):
// - first time (`favorite` null): names the favorite, then saves the base
//   map, its displayed annotations and their listings / templates;
// - base map already a favorite: updates it with the current content (name
//   editable), or removes it from the favorites.
// Mounted only while open: the initial name is read once.
export default function DialogBaseMapFavorite({
  baseMap,
  favorite,
  scopeId,
  visibleAnnotationIds,
  hiddenAnnotationIds,
  onClose,
}) {
  const dispatch = useDispatch();

  // strings

  const addTitleS = "Ajouter aux favoris";
  const updateTitleS = "Mettre à jour le favori";
  const nameLabelS = "Nom du fond de plan favori";
  const addCaptionS =
    "Le fond de plan, ses annotations affichées et leurs gabarits sont enregistrés sur cet appareil.";
  const updateCaptionS =
    "Le favori est remplacé par l'état actuel du fond de plan : annotations affichées et gabarits.";
  const addS = "Ajouter aux favoris";
  const updateS = "Mettre à jour";
  const removeS = "Retirer des favoris";
  const addedS = "Fond de plan ajouté aux favoris";
  const updatedS = "Favori mis à jour";
  const removedS = "Fond de plan retiré des favoris";
  const errorS = "Le favori n'a pas pu être enregistré";

  // state

  const [name, setName] = useState(favorite?.name ?? baseMap?.name ?? "");
  const [loading, setLoading] = useState(false);

  // helpers

  const isUpdate = Boolean(favorite);
  const annotationsCount = visibleAnnotationIds?.length ?? 0;
  const countS = `${annotationsCount} ${
    annotationsCount > 1 ? "annotations affichées" : "annotation affichée"
  } sur ce fond de plan.`;
  const canSave = Boolean(name.trim()) && !loading;

  // handlers

  async function handleSave() {
    if (!canSave) return;
    setLoading(true);
    try {
      const saved = await saveBaseMapFavoriteService({
        baseMapId: baseMap.id,
        name,
        scopeId,
        visibleAnnotationIds,
        hiddenAnnotationIds,
      });
      dispatch(
        setToaster(
          saved
            ? { message: isUpdate ? updatedS : addedS }
            : { message: errorS, isError: true }
        )
      );
      onClose?.();
    } catch (error) {
      console.error("[DialogBaseMapFavorite] save failed", error);
      dispatch(setToaster({ message: errorS, isError: true }));
    } finally {
      setLoading(false);
    }
  }

  async function handleRemove() {
    setLoading(true);
    try {
      await deleteBaseMapFavorite(favorite.id);
      dispatch(setToaster({ message: removedS }));
      onClose?.();
    } finally {
      setLoading(false);
    }
  }

  function handleKeyDown(event) {
    if (event.key === "Enter") handleSave();
  }

  // render

  return (
    <DialogGeneric
      open
      onClose={onClose}
      title={isUpdate ? updateTitleS : addTitleS}
      width={420}
    >
      <BoxFlexVStretch sx={{ p: 2, gap: 2, overflow: "auto" }}>
        <Box>
          <Typography variant="body2" sx={{ fontWeight: "bold", mb: 1 }}>
            {nameLabelS}
          </Typography>
          <TextField
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={handleKeyDown}
            size="small"
            fullWidth
            autoFocus
          />
        </Box>
        <Typography variant="caption" color="text.secondary">
          {isUpdate ? updateCaptionS : addCaptionS} {countS}
        </Typography>
        {isUpdate && (
          <Box>
            <Button
              size="small"
              color="inherit"
              onClick={handleRemove}
              disabled={loading}
              sx={{ color: "text.secondary" }}
            >
              {removeS}
            </Button>
          </Box>
        )}
      </BoxFlexVStretch>

      <Box>
        <ButtonInPanelV2
          label={isUpdate ? updateS : addS}
          onClick={handleSave}
          color="secondary"
          variant="contained"
          disabled={!canSave}
        />
      </Box>
    </DialogGeneric>
  );
}
