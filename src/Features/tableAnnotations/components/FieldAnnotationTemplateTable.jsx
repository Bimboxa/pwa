import { useState } from "react";

import { Box, Button, Typography } from "@mui/material";
import { TableChartOutlined } from "@mui/icons-material";

import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";
import DialogEditTable from "./DialogEditTable";

import createDefaultTable from "../utils/createDefaultTable";
import getTableSummary from "../utils/getTableSummary";

// strings

const titleS = "Tableau";
const editS = "Configurer le tableau";
const dialogTitleS = "Tableau du gabarit";
const hintS =
  "Chaque tableau dessiné avec ce gabarit démarre de cette configuration, puis se modifie indépendamment.";

// Template-level TABLE card: the table (columns, header, style, starting
// rows) every annotation drawn with the template starts from. The copy is
// made at placement (useHandleCommitDrawing) — editing the template later
// does not change the tables already placed.
export default function FieldAnnotationTemplateTable({
  annotationTemplate,
  onChange,
}) {
  // state

  const [open, setOpen] = useState(false);

  // handlers

  function handleSave(table) {
    setOpen(false);
    onChange({ ...annotationTemplate, table });
  }

  // render

  return (
    <WhiteSectionGeneric>
      <Box sx={{ width: 1, display: "flex", flexDirection: "column", gap: 1 }}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <Typography variant="body2" sx={{ fontWeight: "bold", flex: 1 }}>
            {titleS}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {getTableSummary(annotationTemplate?.table)}
          </Typography>
        </Box>
        <Button
          size="small"
          variant="outlined"
          startIcon={<TableChartOutlined />}
          onClick={() => setOpen(true)}
        >
          {editS}
        </Button>
        <Typography variant="caption" color="text.secondary">
          {hintS}
        </Typography>
      </Box>

      {open && (
        <DialogEditTable
          open
          title={dialogTitleS}
          table={annotationTemplate?.table ?? createDefaultTable()}
          onClose={() => setOpen(false)}
          onSave={handleSave}
        />
      )}
    </WhiteSectionGeneric>
  );
}
