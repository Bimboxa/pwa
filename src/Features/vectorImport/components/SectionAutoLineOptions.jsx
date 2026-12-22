import { useEffect, useState } from "react";

import { useDispatch, useSelector } from "react-redux";
import { useLiveQuery } from "dexie-react-hooks";

import { setAutoLineOptions } from "Features/mapEditor/mapEditorSlice";

import {
  Box,
  InputBase,
  Switch,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";

import AnnotationTemplateIcon from "Features/annotations/components/AnnotationTemplateIcon";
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

// Thickness field (cm), one row per value — same look as the value rows of
// the « Contraintes » card (ConstraintValueChip): label on the left, typed
// value right-aligned, unit. The option — hence the detection — only follows
// the typed value when the field is left (blur) or on Enter, never on each
// key.
function FieldThicknessCm({ label, value, onCommit }) {
  // strings

  const unitS = "cm";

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
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 0.75,
        px: 1,
        py: 0.5,
        borderRadius: 1,
        border: "1px solid",
        borderColor: "divider",
        "&:focus-within": {
          borderColor: "primary.main",
          bgcolor: "action.hover",
        },
      }}
    >
      <Typography
        variant="body2"
        sx={{
          flex: 1,
          fontWeight: 600,
          color: "text.secondary",
          fontSize: "0.8rem",
          whiteSpace: "nowrap",
        }}
      >
        {label}
      </Typography>
      <InputBase
        value={text}
        onChange={(event) => setText(event.target.value)}
        onBlur={handleCommit}
        onKeyDown={handleKeyDown}
        inputProps={{
          inputMode: "decimal",
          "aria-label": label,
          style: { textAlign: "right", padding: 0 },
        }}
        sx={{
          width: 56,
          fontWeight: 600,
          fontVariantNumeric: "tabular-nums",
          fontSize: "0.8rem",
        }}
      />
      <Typography
        variant="caption"
        sx={{ color: "text.secondary", fontSize: "0.75rem" }}
      >
        {unitS}
      </Typography>
    </Box>
  );
}

// Body of the drawing helper while « Ligne auto » is armed from the commands
// toolbar (mapEditor.enabledDrawingMode === AUTO_LINE): the options of the
// detection of the walls drawn by the vectors of the base map. No launch
// button: hooks/useAutoLineDetection (mounted by the 2D editor) runs the
// detection when the mode is armed and each time an option changes — the
// thickness fields change the option when they are left, not on each key.
//
// `outline`: body of « Contour auto » (AUTO_OUTLINE,
// hooks/useAutoOutlineDetection) — same options, but the created annotations
// are always bands.
export default function SectionAutoLineOptions({ outline = false }) {
  const dispatch = useDispatch();

  // strings

  const hintS = outline
    ? "Détecte les murs extérieurs du bâtiment principal à partir des vecteurs du fond de plan"
    : "Détecte les murs dessinés par deux lignes parallèles des vecteurs du fond de plan";
  const outlineS =
    "Une bande par mur extérieur, la plus continue possible, ligne principale côté intérieur.";
  const typeS = "Annotation créée";
  const lineS = "Ligne";
  const stripS = "Bande";
  const minS = "Épaisseur mini des murs";
  const maxS = "Épaisseur maxi des murs";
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
          {outline && (
            <Typography variant="caption" color="text.secondary">
              {outlineS}
            </Typography>
          )}
          {!outline && (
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
          )}
          <FieldThicknessCm
            label={minS}
            value={minCm}
            onCommit={(value) => dispatch(setAutoLineOptions({ minCm: value }))}
          />
          <FieldThicknessCm
            label={maxS}
            value={maxCm}
            onCommit={(value) => dispatch(setAutoLineOptions({ maxCm: value }))}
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

      <WhiteSectionGeneric>
        <Box sx={ROW_SX}>
          <Typography variant="body2">{visibleZoneS}</Typography>
          <Switch
            size="small"
            checked={Boolean(visibleZoneOnly)}
            onChange={(e) =>
              dispatch(
                setAutoLineOptions({ visibleZoneOnly: e.target.checked })
              )
            }
            slotProps={{ input: { "aria-label": visibleZoneS } }}
          />
        </Box>
      </WhiteSectionGeneric>
    </Box>
  );
}
