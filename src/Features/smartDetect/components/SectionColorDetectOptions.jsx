import { useDispatch, useSelector } from "react-redux";

import {
  setColorDetectHatched,
  setColorDetectRooms,
} from "../smartDetectSlice";

import { Box, CircularProgress, Typography } from "@mui/material";
import { Colorize } from "@mui/icons-material";

import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";
import FieldCheck from "Features/form/components/FieldCheck";

import BadgeSpaceCommit from "./BadgeSpaceCommit";

// Options of the « Auto » drawing tool (POLYGON_COLOR_DETECT), shown in the
// drawing helper: the invitation to click a colour of the base map, the
// candidates waiting for Space, the « hatched zones » switch and the last
// colour picked.
export default function SectionColorDetectOptions() {
  // strings

  const titleS = "Détection auto";
  const pickS = "Cliquez sur une couleur du fond de plan";
  const hintS =
    "Les zones de cette couleur détectées sur le fond de plan clignotent en vert : Espace crée une surface par zone, Échap les abandonne.";
  const validateS = "Valider les zones détectées";
  const hatchedS = "Zones hachurées";
  const hatchedHintS =
    "Cliquez sur un trait de hachure (ou tout près) : la zone couverte par les hachures est détectée.";
  const plainHintS =
    "Cliquez dans un aplat de couleur : les zones remplies de cette couleur sont détectées.";
  const roomsS = "Détection pièces";
  const roomsHintS =
    "Les zones sont des pièces : contours d'équerre suivant les axes du plan, séparées les unes des autres (murs) et coupées aux passages plus étroits qu'une porte.";
  const lastColorS = "Dernière couleur";
  const runningS = "Détection en cours…";

  // data

  const dispatch = useDispatch();
  const hatched = useSelector((s) => s.smartDetect.colorDetectHatched);
  const rooms = useSelector((s) => s.smartDetect.colorDetectRooms);
  const color = useSelector((s) => s.smartDetect.colorDetectColor);
  const running = useSelector((s) => s.smartDetect.colorDetectRunning);
  const candidateCount = useSelector(
    (s) => s.smartDetect.colorDetectCandidateCount
  );

  // helpers

  const candidatesS =
    candidateCount > 0
      ? `${candidateCount} zone${candidateCount > 1 ? "s" : ""} détectée${candidateCount > 1 ? "s" : ""}`
      : validateS;

  // render

  return (
    <WhiteSectionGeneric>
      <Typography
        variant="caption"
        sx={{
          fontWeight: 700,
          fontSize: "0.7rem",
          textTransform: "uppercase",
          color: "text.secondary",
          letterSpacing: 0.5,
          mb: 0.5,
          display: "block",
        }}
      >
        {titleS}
      </Typography>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 0.5 }}>
        {running ? (
          <CircularProgress size={16} />
        ) : (
          <Colorize fontSize="small" color="secondary" />
        )}
        <Typography variant="body2" sx={{ fontWeight: "bold" }}>
          {running ? runningS : pickS}
        </Typography>
      </Box>
      <Typography
        variant="caption"
        sx={{ display: "block", color: "text.secondary", mb: 0.5 }}
      >
        {hintS}
      </Typography>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 0.5 }}>
        <Typography
          variant="body2"
          sx={{
            flexGrow: 1,
            fontWeight: candidateCount > 0 ? "bold" : undefined,
          }}
        >
          {candidatesS}
        </Typography>
        <BadgeSpaceCommit active={candidateCount > 0} />
      </Box>
      <FieldCheck
        value={hatched}
        onChange={(v) => dispatch(setColorDetectHatched(v))}
        label={hatchedS}
        options={{ type: "switch", showAsInline: true }}
      />
      <Typography
        variant="caption"
        sx={{ display: "block", color: "text.secondary" }}
      >
        {hatched ? hatchedHintS : plainHintS}
      </Typography>
      <FieldCheck
        value={rooms}
        onChange={(v) => dispatch(setColorDetectRooms(v))}
        label={roomsS}
        options={{ type: "switch", showAsInline: true }}
      />
      {rooms && (
        <Typography
          variant="caption"
          sx={{ display: "block", color: "text.secondary" }}
        >
          {roomsHintS}
        </Typography>
      )}
      {color && (
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, mt: 1 }}>
          <Typography variant="body2" sx={{ flexGrow: 1 }}>
            {lastColorS}
          </Typography>
          <Box
            sx={{
              width: 20,
              height: 20,
              borderRadius: "4px",
              border: "1px solid",
              borderColor: "divider",
              bgcolor: color,
            }}
          />
        </Box>
      )}
    </WhiteSectionGeneric>
  );
}
