import { useEffect, useState } from "react";

import { useDispatch, useSelector } from "react-redux";
import { useLiveQuery } from "dexie-react-hooks";

import { setAutoLineOptions } from "Features/mapEditor/mapEditorSlice";

import {
  Box,
  Checkbox,
  FormControlLabel,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";

import AnnotationTemplateIcon from "Features/annotations/components/AnnotationTemplateIcon";
import SectionShortcutHelpers from "Features/annotations/components/SectionShortcutHelpers";
import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";
import BadgeSpaceCommit from "Features/smartDetect/components/BadgeSpaceCommit";

import db from "App/db/db";

const ROW_SX = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 1,
};
const BUTTON_SX = { py: 0.25, px: 1, textTransform: "none" };
const SHORTCUTS = [
  { key: "Espace", label: "Créer les annotations détectées" },
  { key: "Esc", label: "Annuler la détection / Quitter" },
];

// Thickness field (cm). The option — hence the detection — only follows the
// typed value when the field is left (blur) or on Enter, never on each key.
function FieldThicknessCm({ label, value, onCommit }) {
  // state

  const [text, setText] = useState(String(value));

  // effects

  useEffect(() => {
    setText(String(value));
  }, [value]);

  // handlers

  function handleCommit() {
    const number = Number(text.replace(",", "."));
    if (Number.isFinite(number) && number > 0) {
      if (number !== value) onCommit(number);
      setText(String(number));
    } else {
      setText(String(value));
    }
  }

  function handleKeyDown(event) {
    // The keys typed in the field never reach the editor shortcuts.
    event.stopPropagation();
    if (event.key === "Enter") event.target.blur();
  }

  // render

  return (
    <TextField
      size="small"
      label={label}
      value={text}
      onChange={(event) => setText(event.target.value)}
      onBlur={handleCommit}
      onKeyDown={handleKeyDown}
      slotProps={{
        htmlInput: { inputMode: "decimal", style: { textAlign: "right" } },
      }}
      sx={{ width: 96 }}
    />
  );
}

// Body of the drawing helper while « Ligne auto » is armed from the commands
// toolbar (mapEditor.enabledDrawingMode === AUTO_LINE): the options of the
// detection of the walls drawn by the vectors of the base map. No launch
// button: hooks/useAutoLineDetection (mounted by the 2D editor) runs the
// detection when the mode is armed and each time an option changes — the
// thickness fields change the option when they are left, not on each key.
export default function SectionAutoLineOptions() {
  const dispatch = useDispatch();

  // strings

  const hintS =
    "Détecte les murs dessinés par deux lignes parallèles des vecteurs du fond de plan";
  const optionsS = "Options";
  const typeS = "Annotation créée";
  const lineS = "Ligne";
  const stripS = "Bande";
  const thicknessS = "Épaisseur des murs (cm)";
  const minS = "Mini";
  const maxS = "Maxi";
  const visibleZoneS = "Limiter à la zone visible";
  const templateS = "Gabarit des annotations créées";
  const noTemplateS = "Sans gabarit";
  const maskS =
    "Les annotations visibles servent de masque : aucun mur n'est recréé par-dessus.";
  const validateS = "Créer les annotations";

  // data

  const type = useSelector((s) => s.mapEditor.autoLineType);
  const minCm = useSelector((s) => s.mapEditor.autoLineMinCm);
  const maxCm = useSelector((s) => s.mapEditor.autoLineMaxCm);
  const visibleZoneOnly = useSelector(
    (s) => s.mapEditor.autoLineVisibleZoneOnly
  );
  const templateId = useSelector((s) => s.mapEditor.autoLineTemplateId);
  const smartDetectionPresent = useSelector(
    (s) => s.mapEditor.smartDetectionPresent
  );
  const template = useLiveQuery(
    () => (templateId ? db.annotationTemplates.get(templateId) : null),
    [templateId]
  );

  // helpers

  const templateLabel = template?.label ?? noTemplateS;

  // render

  return (
    <Box sx={{ p: 1, display: "flex", flexDirection: "column", gap: 1 }}>
      <Box
        sx={{
          px: 1.5,
          py: 1.5,
          borderRadius: 1,
          bgcolor: "primary.main",
          color: "primary.contrastText",
          fontSize: "0.875rem",
          fontWeight: 600,
          textAlign: "center",
        }}
      >
        {hintS}
      </Box>

      <WhiteSectionGeneric>
        <Box sx={{ display: "flex", flexDirection: "column", gap: 0.5 }}>
          <Typography variant="caption" color="text.secondary">
            {templateS}
          </Typography>
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 1,
              minWidth: 0,
            }}
          >
            <AnnotationTemplateIcon template={template ?? null} size={20} />
            <Typography variant="body2" noWrap sx={{ fontWeight: 600 }}>
              {templateLabel}
            </Typography>
          </Box>
        </Box>
      </WhiteSectionGeneric>

      <WhiteSectionGeneric>
        <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
          <Typography variant="body2" sx={{ fontWeight: "bold" }}>
            {optionsS}
          </Typography>
          <Box sx={ROW_SX}>
            <Typography variant="caption" color="text.secondary">
              {typeS}
            </Typography>
            <ToggleButtonGroup
              size="small"
              exclusive
              value={type === "POLYLINE" ? "POLYLINE" : "STRIP"}
              onChange={(e, value) => {
                if (value) dispatch(setAutoLineOptions({ type: value }));
              }}
            >
              <ToggleButton value="POLYLINE" sx={BUTTON_SX}>
                {lineS}
              </ToggleButton>
              <ToggleButton value="STRIP" sx={BUTTON_SX}>
                {stripS}
              </ToggleButton>
            </ToggleButtonGroup>
          </Box>
          <Box>
            <Typography variant="caption" color="text.secondary">
              {thicknessS}
            </Typography>
            <Box sx={{ display: "flex", gap: 1, mt: 0.75 }}>
              <FieldThicknessCm
                label={minS}
                value={minCm}
                onCommit={(value) =>
                  dispatch(setAutoLineOptions({ minCm: value }))
                }
              />
              <FieldThicknessCm
                label={maxS}
                value={maxCm}
                onCommit={(value) =>
                  dispatch(setAutoLineOptions({ maxCm: value }))
                }
              />
            </Box>
          </Box>
          <FormControlLabel
            control={
              <Checkbox
                size="small"
                checked={Boolean(visibleZoneOnly)}
                onChange={(e) =>
                  dispatch(
                    setAutoLineOptions({ visibleZoneOnly: e.target.checked })
                  )
                }
              />
            }
            label={visibleZoneS}
            slotProps={{ typography: { variant: "body2" } }}
            sx={{ m: 0 }}
          />
          <Typography variant="caption" color="text.secondary">
            {maskS}
          </Typography>
          {smartDetectionPresent && (
            <Box sx={ROW_SX}>
              <Typography variant="body2">{validateS}</Typography>
              <BadgeSpaceCommit active />
            </Box>
          )}
        </Box>
      </WhiteSectionGeneric>

      <SectionShortcutHelpers shortcuts={SHORTCUTS} />
    </Box>
  );
}
