import { Box, Paper, Typography } from "@mui/material";
import { ReportProblemOutlined as WarningIcon } from "@mui/icons-material";

// Shown in place of the 3D viewer when the browser refuses to create a WebGL
// context (GPU process crashed too often, hardware acceleration turned off,
// blocklisted driver…). Restarting the browser is the fix in most cases.
export default function PanelWebglUnavailable() {
  // strings

  const title = "L'affichage 3D est indisponible";
  const description =
    "Votre navigateur n'a pas pu démarrer l'accélération graphique (WebGL).";
  const firstStepLabel = "À faire en premier";
  const firstStep =
    "Fermez complètement votre navigateur (toutes les fenêtres), puis relancez-le.";
  const nextSteps =
    "Si le problème persiste : vérifiez que l'accélération graphique est activée dans les paramètres du navigateur, puis mettez à jour le pilote de la carte graphique.";

  // render

  return (
    <Box
      sx={{
        position: "absolute",
        inset: 0,
        zIndex: 10,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        bgcolor: "background.default",
        p: 2,
      }}
    >
      <Paper
        elevation={3}
        sx={{
          maxWidth: 440,
          p: 3,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 1.5,
          textAlign: "center",
        }}
      >
        <WarningIcon color="warning" sx={{ fontSize: 40 }} />
        <Typography variant="h6">{title}</Typography>
        <Typography variant="body2" color="text.secondary">
          {description}
        </Typography>
        <Box
          sx={{
            width: 1,
            p: 1.5,
            borderRadius: 1,
            bgcolor: "action.hover",
          }}
        >
          <Typography variant="caption" color="text.secondary">
            {firstStepLabel}
          </Typography>
          <Typography variant="body2" sx={{ fontWeight: "bold" }}>
            {firstStep}
          </Typography>
        </Box>
        <Typography variant="caption" color="text.secondary">
          {nextSteps}
        </Typography>
      </Paper>
    </Box>
  );
}
