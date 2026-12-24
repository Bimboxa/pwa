import { useState } from "react";

import {
  Box,
  Button,
  Chip,
  IconButton,
  InputBase,
  MenuItem,
  Select,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { Add, DeleteOutline, Edit } from "@mui/icons-material";

import PageConfigLayout from "Features/scopeConfig/components/PageConfigLayout";
import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";
import WhiteSectionTitle from "Features/form/components/WhiteSectionTitle";

import useDrawnTitleBlocks from "../hooks/useDrawnTitleBlocks";
import useOpenTitleBlockEditor from "../hooks/useOpenTitleBlockEditor";
import {
  createDrawnTitleBlock,
  deleteDrawnTitleBlock,
  renameDrawnTitleBlock,
  setDrawnTitleBlockActive,
} from "../services/drawnTitleBlocksDb";
import {
  TITLE_BLOCK_ORIENTATIONS,
  getOrientationLabel,
} from "../constants/titleBlockContent";
import { PAGE_FORMAT_KEYS } from "Features/portfolioEditor/utils/getPageDimensions";

const rowSx = {
  display: "flex",
  alignItems: "center",
  gap: 1,
  py: 0.75,
  px: 1,
  borderTop: (theme) => `1px solid ${theme.palette.divider}`,
};

// "Généralités > Cartouches" page of the Configuration dialog: the drawn
// title blocks of the device, grouped by sheet (format + orientation). The
// active one of a sheet replaces the default title block on the documents of
// this sheet (Capture tool, Carnet de plans). « Éditer » opens the title
// block in a temporary project where it is drawn with annotations.
export default function PageDrawnTitleBlocks() {
  // strings

  const titleS = "Cartouches";
  const subtitleS =
    "Cartouches dessinés avec des annotations, par format de feuille. Le cartouche actif d'un format remplace le cartouche par défaut dans les captures et les carnets de plans.";
  const newS = "Nouveau cartouche";
  const createS = "Créer et dessiner";
  const emptyS = "Aucun cartouche dessiné.";
  const notDrawnS = "À dessiner";
  const deleteConfirmS = "Supprimer ce cartouche ?";

  // data

  const titleBlocks = useDrawnTitleBlocks();
  const openTitleBlockEditor = useOpenTitleBlockEditor();

  // state

  const [name, setName] = useState("");
  const [format, setFormat] = useState("A3");
  const [orientation, setOrientation] = useState("landscape");
  const [busy, setBusy] = useState(false);

  // helpers

  const sheets = [];
  (titleBlocks ?? []).forEach((titleBlock) => {
    const key = `${titleBlock.format}_${titleBlock.orientation}`;
    let sheet = sheets.find((s) => s.key === key);
    if (!sheet) {
      sheet = {
        key,
        format: titleBlock.format,
        orientation: titleBlock.orientation,
        items: [],
      };
      sheets.push(sheet);
    }
    sheet.items.push(titleBlock);
  });
  sheets.sort(
    (a, b) =>
      PAGE_FORMAT_KEYS.indexOf(a.format) - PAGE_FORMAT_KEYS.indexOf(b.format) ||
      a.orientation.localeCompare(b.orientation)
  );

  // handlers

  async function handleEdit(titleBlock) {
    if (busy) return;
    setBusy(true);
    try {
      await openTitleBlockEditor(titleBlock);
    } catch (e) {
      console.error("[PageDrawnTitleBlocks] open editor failed", e);
    } finally {
      setBusy(false);
    }
  }

  async function handleCreate() {
    if (busy) return;
    const titleBlock = await createDrawnTitleBlock({
      name: name || `Cartouche ${format} ${getOrientationLabel(orientation)}`,
      format,
      orientation,
    });
    setName("");
    await handleEdit(titleBlock);
  }

  function handleDelete(titleBlock) {
    if (!window.confirm(deleteConfirmS)) return;
    deleteDrawnTitleBlock(titleBlock.id);
  }

  // render

  return (
    <PageConfigLayout title={titleS} subtitle={subtitleS}>
      <WhiteSectionGeneric>
        <WhiteSectionTitle>{newS}</WhiteSectionTitle>
        <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5, p: 1 }}>
          <TextField
            size="small"
            label="Nom"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Box sx={{ display: "flex", gap: 1 }}>
            <Select
              size="small"
              value={format}
              onChange={(e) => setFormat(e.target.value)}
              sx={{ flex: 1 }}
            >
              {PAGE_FORMAT_KEYS.map((key) => (
                <MenuItem key={key} value={key}>
                  {key}
                </MenuItem>
              ))}
            </Select>
            <Select
              size="small"
              value={orientation}
              onChange={(e) => setOrientation(e.target.value)}
              sx={{ flex: 1 }}
            >
              {TITLE_BLOCK_ORIENTATIONS.map((o) => (
                <MenuItem key={o.key} value={o.key}>
                  {o.label}
                </MenuItem>
              ))}
            </Select>
          </Box>
          <Button
            variant="contained"
            size="small"
            startIcon={<Add />}
            disabled={busy}
            onClick={handleCreate}
            sx={{ textTransform: "none", alignSelf: "flex-start" }}
          >
            {createS}
          </Button>
        </Box>
      </WhiteSectionGeneric>

      {titleBlocks && sheets.length === 0 && (
        <Typography variant="body2" color="text.secondary">
          {emptyS}
        </Typography>
      )}

      {sheets.map((sheet) => (
        <WhiteSectionGeneric key={sheet.key}>
          <WhiteSectionTitle>
            {`${sheet.format} · ${getOrientationLabel(sheet.orientation)}`}
          </WhiteSectionTitle>
          {sheet.items.map((titleBlock) => (
            <Box key={titleBlock.id} sx={rowSx}>
              <Tooltip title="Utiliser pour ce format">
                <Switch
                  size="small"
                  checked={Boolean(titleBlock.isActive)}
                  onChange={(e) =>
                    setDrawnTitleBlockActive(titleBlock.id, e.target.checked)
                  }
                />
              </Tooltip>
              <InputBase
                key={titleBlock.name}
                defaultValue={titleBlock.name}
                onBlur={(e) =>
                  renameDrawnTitleBlock(titleBlock.id, e.target.value)
                }
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.target.blur();
                  e.stopPropagation();
                }}
                sx={{ flex: 1, minWidth: 0, fontSize: 14 }}
              />
              {!titleBlock.hasContent && (
                <Chip label={notDrawnS} size="small" variant="outlined" />
              )}
              <Tooltip title="Éditer">
                <span>
                  <IconButton
                    size="small"
                    disabled={busy}
                    onClick={() => handleEdit(titleBlock)}
                  >
                    <Edit fontSize="small" />
                  </IconButton>
                </span>
              </Tooltip>
              <Tooltip title="Supprimer">
                <IconButton
                  size="small"
                  onClick={() => handleDelete(titleBlock)}
                >
                  <DeleteOutline fontSize="small" />
                </IconButton>
              </Tooltip>
            </Box>
          ))}
        </WhiteSectionGeneric>
      ))}
    </PageConfigLayout>
  );
}
