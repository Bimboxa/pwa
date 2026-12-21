import { useDispatch, useSelector } from "react-redux";

import { setShowCreateBaseMapSection } from "Features/mapEditor/mapEditorSlice";

import useIsMobile from "Features/layout/hooks/useIsMobile";

import { Box, Button, Typography } from "@mui/material";
import Add from "@mui/icons-material/Add";

// Message laid over an editor (2D or 3D) while the scope has no base map: an
// annotation always needs a host base map, so nothing can be drawn yet. The
// editor stays usable underneath; the button opens the "create a base map"
// section, and so does a file dropped on the editor.
// The « F » line points at the blank page shortcut: the CREATE_BLANK_BASE_MAP
// command in 3D (placement under the cursor), a direct A3 landscape 1:50 page
// in 2D (MapNoBaseMapHint).
// Mounted by ThreedBaseMapFileDrop (3D) and MapNoBaseMapHint (2D), which own
// the "no base map" test (none visible in the scope — the folders hidden for
// the scope do not count), the file drop and the « F » key.
//
// `dropS`: the drag and drop line (names the editor).
//
// Phone: no file drop and no keyboard — a compact card (message + full-width
// button) under the axes gizmo of the top right corner.
const PHONE_TOP_PX = 136;

export default function NoBaseMapHint({
  dropS = "Glissez-déposez une image ou un PDF dans la scène",
}) {
  const dispatch = useDispatch();

  // strings

  const messageS = "Ajoutez un fond de plan pour commencer à dessiner";
  const blankPageBeforeS = "Ou appuyez sur";
  const blankPageKeyS = "F";
  const blankPageAfterS = "pour partir d'une page blanche";
  const addS = "Ajouter un fond de plan";
  const phoneS = "Photo, image, PDF ou modèle 3D.";

  // data

  const showCreateSection = useSelector(
    (s) => s.mapEditor.showCreateBaseMapSection
  );
  const isMobile = useIsMobile();

  // handlers

  function handleAddClick() {
    dispatch(setShowCreateBaseMapSection(true));
  }

  // render

  if (showCreateSection) return null;

  if (isMobile) {
    return (
      <Box
        sx={{
          position: "absolute",
          top: PHONE_TOP_PX,
          left: 12,
          right: 12,
          zIndex: 2,
          display: "flex",
          flexDirection: "column",
          gap: 1,
          p: 1.5,
          borderRadius: 2,
          bgcolor: "background.paper",
          boxShadow: 2,
        }}
      >
        <Box>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {messageS}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {phoneS}
          </Typography>
        </Box>
        <Button
          fullWidth
          variant="contained"
          color="secondary"
          startIcon={<Add />}
          onClick={handleAddClick}
        >
          {addS}
        </Button>
      </Box>
    );
  }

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
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ display: "block" }}
          >
            {dropS}
          </Typography>
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ display: "flex", alignItems: "center", gap: 0.5, mt: 0.25 }}
          >
            {blankPageBeforeS}
            <Box
              component="kbd"
              sx={{
                px: "5px",
                minWidth: 18,
                height: 18,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                border: "1px solid",
                borderColor: "divider",
                borderBottomWidth: 2,
                borderRadius: "4px",
                bgcolor: "action.hover",
                fontFamily: "inherit",
                fontSize: 11,
                fontWeight: 700,
                lineHeight: 1,
                color: "text.primary",
              }}
            >
              {blankPageKeyS}
            </Box>
            {blankPageAfterS}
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
