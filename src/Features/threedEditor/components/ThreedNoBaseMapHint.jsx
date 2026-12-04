import { useDispatch, useSelector } from "react-redux";

import { setShowCreateBaseMapSection } from "Features/mapEditor/mapEditorSlice";

import useBaseMaps from "Features/baseMaps/hooks/useBaseMaps";
import useBaseMapFileDropHandlers from "Features/threedEditor/hooks/useBaseMapFileDropHandlers";

import { Box, Button, Typography } from "@mui/material";
import Add from "@mui/icons-material/Add";

// Message laid over the 3D scene while the scope has no base map: an
// annotation always needs a host base map, so nothing can be drawn yet. The
// scene stays usable underneath (orbit, grid, scale figure); the button opens
// the "create a base map" section, and so does a file dropped on the scene
// (useBaseMapFileDropHandlers, bound to `containerRef` — the editor container).
// "No base map" = none visible in the scope (the folders hidden for the scope
// do not count). Child of MainThreedEditor so the base maps query does not
// re-render the parent.
export default function ThreedNoBaseMapHint({ containerRef }) {
  const dispatch = useDispatch();

  // strings

  const messageS = "Ajoutez un fond de plan pour commencer à dessiner";
  const dropS = "Glissez-déposez une image ou un PDF dans la scène";
  const addS = "Ajouter un fond de plan";

  // data

  const scopeId = useSelector((s) => s.scopes.selectedScopeId);
  const showCreateSection = useSelector(
    (s) => s.mapEditor.showCreateBaseMapSection
  );
  // undefined while the query loads: no hint flash on scope open
  const { value: baseMaps } = useBaseMaps();

  // helpers

  const hasNoBaseMap =
    Boolean(scopeId) && Array.isArray(baseMaps) && baseMaps.length === 0;

  useBaseMapFileDropHandlers(containerRef, hasNoBaseMap);

  // handlers

  function handleAddClick() {
    dispatch(setShowCreateBaseMapSection(true));
  }

  // render

  if (!hasNoBaseMap || showCreateSection) return null;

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
