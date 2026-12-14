import { useDispatch, useSelector } from "react-redux";

import { setMeshBrushIgnoreSoftEdges } from "Features/mapEditor/mapEditorSlice";

import { Box, Switch, Tooltip, Typography } from "@mui/material";

// « Ignorer les arêtes de facettes » (edge brushes: « Pinceau » in edge mode,
// business object link brush): the edges the 3D view does not draw — facet
// seams of curved surfaces, folding by less than the wireframe crease angle —
// are neither picked nor painted (selectMeshBrushMinFoldDeg).
export default function SwitchIgnoreSoftEdges() {
  const dispatch = useDispatch();

  // strings

  const labelS = "Ignorer les arêtes de facettes";
  const tooltipS =
    "Surfaces courbes : seules les arêtes affichées sont peintes (angle du réglage « Afficher les arêtes »)";

  // data

  const checked = useSelector((s) => s.mapEditor.meshBrushIgnoreSoftEdges);

  // handlers

  function handleChange(e) {
    dispatch(setMeshBrushIgnoreSoftEdges(e.target.checked));
  }

  // render

  return (
    <Tooltip title={tooltipS} placement="left">
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 1,
        }}
      >
        <Typography variant="caption" color="text.secondary">
          {labelS}
        </Typography>
        <Switch
          size="small"
          checked={Boolean(checked)}
          onChange={handleChange}
        />
      </Box>
    </Tooltip>
  );
}
