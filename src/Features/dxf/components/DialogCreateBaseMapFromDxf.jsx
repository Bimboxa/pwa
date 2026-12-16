import { useState } from "react";
import PropTypes from "prop-types";

import { MenuItem, TextField } from "@mui/material";

import DialogVectorImport from "Features/vectorImport/components/DialogVectorImport";
import useCreateBaseMapFromDxf from "../hooks/useCreateBaseMapFromDxf";

import { getVectorFrame } from "Features/vectorImport/utils/vectorFrame.js";
import { DXF_UNITS } from "../utils/dxfUnits.js";

const STRINGS = {
  title: "Importer un fond de plan DXF",
  formatLabel: "DXF",
  timeout:
    "La lecture du DXF a dépassé 30 secondes. Exportez une sélection plus petite.",
  readError: "Impossible de lire le DXF. Vérifiez le fichier et réessayez.",
  openError: "Impossible d’ouvrir le fichier DXF.",
  createError: "L’import du DXF a échoué.",
  previewAria: "Aperçu du DXF selon les calques visibles",
  footnote:
    "TEXT et MTEXT deviennent des textes éditables, avec une mise en forme uniforme. Les cotations sont décomposées en traits, flèches et textes ; elles ne se recalculent pas automatiquement. Les HATCH deviennent des polygones avec évidements et hachures diagonales, ou un remplissage plein pour les aplats.",
};

const createParseWorker = () =>
  new Worker(new URL("../workers/parseDxf.worker.js", import.meta.url), {
    type: "module",
  });
const getFrame = (drawing, resolution) =>
  getVectorFrame(drawing.bounds, resolution);

export default function DialogCreateBaseMapFromDxf({
  file,
  listing,
  onClose,
  onCreated,
}) {
  // strings

  const unitS = "Unité du dessin";
  const unitMissingS = "Unité absente ou inconnue : choisissez-la.";
  const chooseUnitS = "Choisir l’unité";

  // state

  const [unitCode, setUnitCode] = useState("");
  const [creating, setCreating] = useState(false);

  // data

  const createBaseMap = useCreateBaseMapFromDxf();
  const unit = DXF_UNITS.find((unit) => unit.code === unitCode);

  // handlers

  function handleDrawingParsed(drawing) {
    setUnitCode(
      DXF_UNITS.some((unit) => unit.code === drawing.unitCode)
        ? drawing.unitCode
        : ""
    );
  }

  async function handleCreate(args) {
    setCreating(true);
    try {
      return await createBaseMap({ ...args, file, unit, listing });
    } finally {
      setCreating(false);
    }
  }

  // render

  return (
    <DialogVectorImport
      file={file}
      defaultName={file.name.replace(/\.dxf$/i, "")}
      strings={STRINGS}
      createParseWorker={createParseWorker}
      getFrame={getFrame}
      onDrawingParsed={handleDrawingParsed}
      scaleIsValid={Boolean(unit)}
      scaleFields={
        <TextField
          select
          label={unitS}
          value={unitCode}
          onChange={(e) => setUnitCode(e.target.value)}
          disabled={creating}
          size="small"
          sx={{ minWidth: 160 }}
          error={!unit}
          helperText={!unit ? unitMissingS : undefined}
        >
          <MenuItem value="" disabled>
            {chooseUnitS}
          </MenuItem>
          {DXF_UNITS.map((unit) => (
            <MenuItem key={unit.code} value={unit.code}>
              {unit.label}
            </MenuItem>
          ))}
        </TextField>
      }
      onCreate={handleCreate}
      onClose={onClose}
      onCreated={onCreated}
    />
  );
}

DialogCreateBaseMapFromDxf.propTypes = {
  file: PropTypes.object.isRequired,
  listing: PropTypes.object,
  onClose: PropTypes.func.isRequired,
  onCreated: PropTypes.func.isRequired,
};
