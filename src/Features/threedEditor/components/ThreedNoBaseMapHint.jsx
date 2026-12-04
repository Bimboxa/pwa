import { useDispatch, useSelector } from "react-redux";

import { setShowCreateBaseMapSection } from "Features/mapEditor/mapEditorSlice";

import { Box, Button, Typography } from "@mui/material";
import Add from "@mui/icons-material/Add";

// Message laid over the 3D scene while the scope has no base map: an
// annotation always needs a host base map, so nothing can be drawn yet. The
// scene stays usable underneath (orbit, grid, scale figure); the button opens
// the "create a base map" section, and so does a file dropped on the scene.
// Mounted by ThreedBaseMapFileDrop, which owns the "no base map" test (none
// visible in the scope — the folders hidden for the scope do not count) and
// the file drop.
export default function ThreedNoBaseMapHint() {
  const dispatch = useDispatch();

  // strings

  const messageS = "Ajoutez un fond de plan pour commencer à dessiner";
  const dropS = "Glissez-déposez une image ou un PDF dans la scène";
  const addS = "Ajouter un fond de plan";

  // data

  const showCreateSection = useSelector(
    (s) => s.mapEditor.showCreateBaseMapSection
  );

  // handlers

  function handleAddClick() {
    dispatch(setShowCreateBaseMapSection(true));
  }

  // render

  if (showCreateSection) return null;

  return (
    <Box
      sx={{
        position: "absolute",
        top: 72,
        left: 0,
        right: 0,
        zIndex: 2,
        display: "flex",
        justifyContent: "center",
        pointerEvents: "none",
      }}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 2,
          px: 2,
          py: 1,
          borderRadius: 2,
          bgcolor: "background.paper",
          boxShadow: 2,
          pointerEvents: "auto",
        }}
      >
        <Box>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {messageS}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {dropS}
          </Typography>
        </Box>
        <Button
          size="small"
          variant="contained"
          color="secondary"
          startIcon={<Add />}
          onClick={handleAddClick}
        >
          {addS}
        </Button>
      </Box>
    </Box>
  );
}
