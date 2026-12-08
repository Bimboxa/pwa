import { useState } from "react";

import { useDispatch, useSelector } from "react-redux";

import { triggerBaseMapsUpdate } from "Features/baseMaps/baseMapsSlice";
import { triggerEntitiesTableUpdate } from "Features/entities/entitiesSlice";
import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";

import { Box, Typography, TextField, Switch } from "@mui/material";

import DialogGeneric from "Features/layout/components/DialogGeneric";
import BoxFlexVStretch from "Features/layout/components/BoxFlexVStretch";
import ButtonInPanelV2 from "Features/layout/components/ButtonInPanelV2";
import FieldMeasure from "Features/threedEditor/components/FieldMeasure";

import duplicateBaseMapService from "../services/duplicateBaseMapService";

const AXES = ["x", "y", "z"];

// Mounted only while a base map is being duplicated (the host renders it
// conditionally), so the initial state is read from `baseMap` once.
export default function DialogDuplicateBaseMap({ baseMap, onClose }) {
  const dispatch = useDispatch();

  // strings

  const title = "Dupliquer le fond de plan";
  const nameLabel = "Nom du fond de plan";
  const translationLabel = "Translation";
  const withAnnotationsLabel = "Avec les annotations";
  const withAnnotationsCaption =
    "Les annotations dessinées sur le fond de plan sont copiées sur le duplicata.";
  const duplicateS = "Dupliquer";

  // data

  const scopeId = useSelector((s) => s.scopes.selectedScopeId);

  // state

  const [name, setName] = useState(`${baseMap?.name ?? ""} (copie)`);
  const [translation, setTranslation] = useState({ x: "0", y: "0", z: "0" });
  const [withAnnotations, setWithAnnotations] = useState(false);
  const [loading, setLoading] = useState(false);

  // helpers

  const canDuplicate = Boolean(name.trim()) && !loading;

  // handlers

  function handleTranslationChange(axis, value) {
    setTranslation((t) => ({ ...t, [axis]: value }));
  }

  async function handleDuplicate() {
    if (!canDuplicate) return;
    setLoading(true);
    try {
      await duplicateBaseMapService({
        baseMapId: baseMap.id,
        name,
        translation: {
          x: parseFloat(translation.x) || 0,
          y: parseFloat(translation.y) || 0,
          z: parseFloat(translation.z) || 0,
        },
        withAnnotations,
        scopeId,
      });
      dispatch(triggerEntitiesTableUpdate("baseMaps"));
      dispatch(triggerBaseMapsUpdate());
      if (withAnnotations) dispatch(triggerAnnotationsUpdate());
      onClose?.();
    } finally {
      setLoading(false);
    }
  }

  // render

  return (
    <DialogGeneric open onClose={onClose} title={title} width={420}>
      <BoxFlexVStretch sx={{ p: 2, gap: 2, overflow: "auto" }}>
        <Box>
          <Typography variant="body2" sx={{ fontWeight: "bold", mb: 1 }}>
            {nameLabel}
          </Typography>
          <TextField
            value={name}
            onChange={(e) => setName(e.target.value)}
            size="small"
            fullWidth
            autoFocus
          />
        </Box>

        <Box>
          <Typography variant="body2" sx={{ fontWeight: "bold", mb: 1 }}>
            {translationLabel}
          </Typography>
          <Box sx={{ display: "flex", alignItems: "center", gap: 2 }}>
            {AXES.map((axis) => (
              <FieldMeasure
                key={axis}
                label={axis.toUpperCase()}
                value={translation[axis]}
                onChange={(value) => handleTranslationChange(axis, value)}
                width={64}
              />
            ))}
          </Box>
        </Box>

        <Box>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            <Typography variant="body2" sx={{ fontWeight: "bold", flex: 1 }}>
              {withAnnotationsLabel}
            </Typography>
            <Switch
              size="small"
              checked={withAnnotations}
              onChange={(e) => setWithAnnotations(e.target.checked)}
            />
          </Box>
          <Typography variant="caption" color="text.secondary">
            {withAnnotationsCaption}
          </Typography>
        </Box>
      </BoxFlexVStretch>

      <Box>
        <ButtonInPanelV2
          label={duplicateS}
          onClick={handleDuplicate}
          color="secondary"
          variant="contained"
          disabled={!canDuplicate}
        />
      </Box>
    </DialogGeneric>
  );
}
