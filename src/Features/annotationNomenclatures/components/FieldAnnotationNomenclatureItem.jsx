import { useEffect, useState } from "react";

import { useDispatch, useSelector } from "react-redux";
import { useLiveQuery } from "dexie-react-hooks";

import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";

import {
  Box,
  Typography,
  ToggleButtonGroup,
  ToggleButton,
  TextField,
} from "@mui/material";

import db from "App/db/db";
import useUpdateAnnotation from "Features/annotations/hooks/useUpdateAnnotation";

import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";

import { toggleGroupSx } from "Features/annotations/constants/fieldSx";

import {
  DEFAULT_POINTER_STYLE,
  POINTER_STYLE_OPTIONS,
} from "../constants/nomenclatureConstants";
import setNomenclatureRowNumberService from "../services/setNomenclatureRowNumberService";
import { getNomenclatureRowNumber } from "../utils/nomenclatureTable";

// strings

const numberS = "Repère";
const titleS = "Pointeur";
const hintS =
  "Le repère est celui de la ligne de la nomenclature : le modifier ici met à jour le tableau et les autres pastilles de la ligne.";

// Per-annotation card of a nomenclature item (properties panel): its number
// (the one of its row in the table) and the style of its pointer — arrow or
// dot.
export default function FieldAnnotationNomenclatureItem({ annotation }) {
  const dispatch = useDispatch();
  const updateAnnotation = useUpdateAnnotation();

  // data - the number lives in the row of the table (the panel reads the
  // stored item, whose label is only the number it was created with)

  const annotationsUpdatedAt = useSelector(
    (s) => s.annotations.annotationsUpdatedAt
  );
  const nomenclatureId = annotation?.nomenclatureId;
  const rowId = annotation?.nomenclatureRowId;
  const rowNumber = useLiveQuery(async () => {
    if (!nomenclatureId || !rowId) return null;
    const row = await db.annotations.get(nomenclatureId);
    return row?.table ? getNomenclatureRowNumber(row.table, rowId) : null;
  }, [nomenclatureId, rowId, annotationsUpdatedAt]);

  // helpers

  const pointerStyle = annotation?.pointerStyle ?? DEFAULT_POINTER_STYLE;
  const number = String(rowNumber ?? annotation?.label ?? "");

  // state

  const [draft, setDraft] = useState(number);
  useEffect(() => {
    setDraft(number);
  }, [number, annotation?.id]);

  // handlers

  async function commitNumber() {
    const next = draft.trim();
    if (next === number || !annotation?.nomenclatureId) return;
    const written = await setNomenclatureRowNumberService({
      nomenclatureId: annotation.nomenclatureId,
      rowId: annotation.nomenclatureRowId,
      number: next,
    });
    if (written) dispatch(triggerAnnotationsUpdate());
    else setDraft(number);
  }

  function handleNumberKeyDown(e) {
    e.stopPropagation();
    if (e.key === "Enter") e.target.blur();
    if (e.key === "Escape") {
      setDraft(number);
      e.target.blur();
    }
  }

  async function handleChange(e, next) {
    if (next === null || !annotation?.id) return;
    await updateAnnotation({ id: annotation.id, pointerStyle: next });
  }

  // render

  return (
    <WhiteSectionGeneric>
      <Box sx={{ width: 1, display: "flex", flexDirection: "column", gap: 1 }}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <Typography variant="body2" sx={{ fontWeight: "bold", flex: 1 }}>
            {numberS}
          </Typography>
          <TextField
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitNumber}
            onKeyDown={handleNumberKeyDown}
            size="small"
            sx={{ width: 90 }}
            slotProps={{ htmlInput: { sx: { textAlign: "center", py: 0.5 } } }}
          />
        </Box>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <Typography variant="body2" sx={{ fontWeight: "bold", flex: 1 }}>
            {titleS}
          </Typography>
          <ToggleButtonGroup
            value={pointerStyle}
            exclusive
            onChange={handleChange}
            size="small"
            sx={toggleGroupSx}
          >
            {POINTER_STYLE_OPTIONS.map((option) => (
              <ToggleButton key={option.key} value={option.key}>
                {option.label}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </Box>
        <Typography variant="caption" color="text.secondary">
          {hintS}
        </Typography>
      </Box>
    </WhiteSectionGeneric>
  );
}
