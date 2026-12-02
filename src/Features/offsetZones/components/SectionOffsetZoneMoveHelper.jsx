import { useDispatch, useSelector, useStore } from "react-redux";

import { selectOffsetZoneMove } from "../offsetZoneMoveSlice";

import { Paper } from "@mui/material";

import SectionTransformToolHelper from "Features/annotationTransform/components/SectionTransformToolHelper";
import FieldNumberCompact from "Features/threedMesh/components/FieldNumberCompact";

import { commitOffsetZoneMove } from "../services/offsetZoneMoveService";

const SHORTCUTS = [
  { key: "Clic", label: "Point de départ, puis destination" },
  { key: "Entrée", label: "Valider le décalage saisi" },
  { key: "Esc", label: "Annuler" },
];

// Drawing-helper body of « Déplacer » (M) on an offset zone, 3D editor (see
// MoveOffsetZoneOverlayThreed for the pointer logic): the step hint, the
// shift in meters — live while the pointer drives it, or typed (committed on
// blur / Enter) — and the shortcuts.
export default function SectionOffsetZoneMoveHelper() {
  const dispatch = useDispatch();
  const store = useStore();

  // strings

  const grabHintS =
    "Cliquez un point de départ sur la zone, ou saisissez le décalage";
  const dropHintS =
    "Cliquez la destination — déplacement le long de la normale du fond de plan";
  const offsetS = "Décalage";
  const unitS = "m";

  // data

  const { liveOffset, grabbed } = useSelector(selectOffsetZoneMove);

  // handlers

  // Blur of the field (Enter blurs it): an edited value ends the move.
  function handleCommitText(text) {
    const trimmed = String(text ?? "").trim().replace(",", ".");
    if (trimmed === "") return;
    const value = Number(trimmed);
    if (!Number.isFinite(value) || value === liveOffset) return;
    commitOffsetZoneMove({ state: store.getState(), dispatch, value });
  }

  function handleKeyDownCapture(e) {
    if (e.target?.tagName !== "INPUT") return;
    if (e.key === "Enter") {
      e.preventDefault();
      e.target.blur();
    }
  }

  // render

  return (
    <SectionTransformToolHelper
      hint={grabbed ? dropHintS : grabHintS}
      shortcuts={SHORTCUTS}
    >
      <Paper
        variant="outlined"
        onKeyDownCapture={handleKeyDownCapture}
        sx={{
          px: 0.5,
          borderRadius: 1,
          bgcolor: "background.paper",
          minWidth: 320,
        }}
      >
        <FieldNumberCompact
          label={offsetS}
          value={liveOffset}
          onCommitText={handleCommitText}
          unit={unitS}
        />
      </Paper>
    </SectionTransformToolHelper>
  );
}
