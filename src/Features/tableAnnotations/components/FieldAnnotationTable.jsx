import { useDispatch } from "react-redux";

import { setEditedTableAnnotationId } from "../tableAnnotationsSlice";

import { Box, Button, Typography } from "@mui/material";
import { TableChartOutlined } from "@mui/icons-material";

import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";

import getTableSummary from "../utils/getTableSummary";

// strings

const titleS = "Tableau";
const editS = "Modifier le tableau";

// Per-annotation TABLE card (properties panel): size summary + the button
// opening the table editor (DialogEditAnnotationTable).
export default function FieldAnnotationTable({ annotation }) {
  const dispatch = useDispatch();

  // handlers

  function handleEdit() {
    if (!annotation?.id) return;
    dispatch(setEditedTableAnnotationId(annotation.id));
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
            {getTableSummary(annotation?.table)}
          </Typography>
        </Box>
        <Button
          size="small"
          variant="outlined"
          startIcon={<TableChartOutlined />}
          onClick={handleEdit}
        >
          {editS}
        </Button>
      </Box>
    </WhiteSectionGeneric>
  );
}
