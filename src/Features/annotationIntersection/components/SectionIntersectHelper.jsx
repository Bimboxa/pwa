import { useDispatch, useSelector } from "react-redux";

import { setIntersectConvertParametric } from "Features/threedEditor/threedEditorSlice";

import { Box, Button, Paper, Switch, Typography } from "@mui/material";

import SectionTransformToolHelper from "Features/annotationTransform/components/SectionTransformToolHelper";
import ShortcutBadge from "Features/smartDetect/components/ShortcutBadge";

import { runIntersectCommit } from "../services/intersectSessionStore";

const SHORTCUTS = [
  { key: "Espace", label: "Tracer l'intersection" },
  { key: "Esc", label: "Quitter sans modifier" },
];

const plural = (count, one, many) => (count > 1 ? many : one);

function getHint(summary, convertParametric) {
  if (!summary || summary.status !== "ready") {
    return "Calcul de l'intersection…";
  }
  const { hostCount, parametricCount } = summary;
  if (hostCount) {
    return `Espace pour tracer l'intersection sur ${hostCount} ${plural(hostCount, "annotation", "annotations")}`;
  }
  if (parametricCount && !convertParametric) {
    return "Aucune annotation modifiable : activez l'option ci-dessous";
  }
  return "Les annotations sélectionnées ne se traversent pas";
}

function getNotes(summary, convertParametric) {
  if (!summary || summary.status !== "ready") return [];
  const { danglingCount, parametricCount, skipped } = summary;
  const notes = [];
  if (parametricCount && !convertParametric) {
    notes.push(
      `${parametricCount} ${plural(parametricCount, "objet paramétrique ne sera pas modifié", "objets paramétriques ne seront pas modifiés")}`
    );
  } else if (skipped?.NOT_EDITABLE) {
    notes.push(
      `${skipped.NOT_EDITABLE} ${plural(skipped.NOT_EDITABLE, "objet ne peut pas être transformé en mesh", "objets ne peuvent pas être transformés en mesh")}`
    );
  }
  if (danglingCount) {
    notes.push(
      `${danglingCount} ${plural(danglingCount, "tracé ignoré", "tracés ignorés")} : l'intersection s'arrête au milieu d'une face`
    );
  }
  if (skipped?.HOST) {
    notes.push(
      `${skipped.HOST} ${plural(skipped.HOST, "annotation ignorée", "annotations ignorées")} : ouvertures ou soustractions en cours`
    );
  }
  if (skipped?.FAILED) {
    notes.push(
      `${skipped.FAILED} ${plural(skipped.FAILED, "annotation non traitée", "annotations non traitées")} (géométrie non exploitable)`
    );
  }
  return notes;
}

// ---------------------------------------------------------------------------
// SectionIntersectHelper — drawing-helper body of the 3D « Intersection »
// tool (threedEditor.intersectMode, useIntersectMode): what the preview
// found, the « Transformer en mesh… » option and the « Tracer » action.
// ---------------------------------------------------------------------------

export default function SectionIntersectHelper() {
  const dispatch = useDispatch();

  // strings

  const optionS =
    "Transformer en mesh les objets 3D paramétriques (révolution, extrusion…)";
  const commitS = "Tracer l'intersection";

  // data

  const summary = useSelector((s) => s.threedEditor.intersectMode.summary);
  const convertParametric = useSelector(
    (s) => s.threedEditor.intersectMode.convertParametric
  );

  // helpers

  const notes = getNotes(summary, convertParametric);
  const canCommit = summary?.status === "ready" && summary.hostCount > 0;

  // handlers

  function handleToggle(e) {
    // Espace must reach the tool, not toggle a focused switch.
    e.target.blur();
    dispatch(setIntersectConvertParametric(!convertParametric));
  }

  function handleCommit(e) {
    e.currentTarget.blur();
    runIntersectCommit();
  }

  // render

  return (
    <SectionTransformToolHelper
      hint={getHint(summary, convertParametric)}
      shortcuts={SHORTCUTS}
    >
      <Paper
        variant="outlined"
        sx={{
          p: 1,
          borderRadius: 2,
          bgcolor: "background.paper",
          display: "flex",
          flexDirection: "column",
          gap: 1,
        }}
      >
        <Box
          sx={{
            px: 0.5,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 1,
          }}
        >
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            {optionS}
          </Typography>
          <Switch
            size="small"
            checked={convertParametric}
            onChange={handleToggle}
            inputProps={{ "aria-label": optionS }}
          />
        </Box>
        {notes.map((note) => (
          <Typography
            key={note}
            variant="caption"
            sx={{ px: 0.5, color: "text.secondary" }}
          >
            {note}
          </Typography>
        ))}
        <Button
          size="small"
          variant="contained"
          disabled={!canCommit}
          onClick={handleCommit}
          endIcon={<ShortcutBadge>Espace</ShortcutBadge>}
        >
          {commitS}
        </Button>
      </Paper>
    </SectionTransformToolHelper>
  );
}
