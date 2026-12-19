import { useSelector, useDispatch } from "react-redux";

import { setLightMode3d } from "Features/threedEditor/threedEditorSlice";

import { Box, Card, Switch, Typography } from "@mui/material";

// Light 3D rendering card — device-local preference (persisted by the
// setLightMode3d reducer). Shown in the Configuration dialog (PageEditor3d).
export default function SectionLightMode3d() {
  const dispatch = useDispatch();

  // strings

  const titleS = "Mode allégé";
  const helperS =
    "Pour les téléphones et les appareils peu puissants : résolution réduite pendant les déplacements de la caméra, sans ombres portées. L'image retrouve sa netteté à l'arrêt.";

  // data

  const lightMode3d = useSelector((s) => s.threedEditor.lightMode3d);

  // handlers

  function handleChange(event) {
    dispatch(setLightMode3d(event.target.checked));
  }

  // render

  return (
    <Card variant="outlined" sx={{ p: 1.5, mb: 1.5 }}>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        <Typography variant="subtitle2" sx={{ fontWeight: 700, flex: 1 }}>
          {titleS}
        </Typography>
        <Switch checked={lightMode3d} onChange={handleChange} />
      </Box>
      <Typography variant="body2" color="text.secondary">
        {helperS}
      </Typography>
    </Card>
  );
}
