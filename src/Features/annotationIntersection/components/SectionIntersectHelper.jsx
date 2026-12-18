import { useDispatch, useSelector } from "react-redux";

import { setIntersectConvertParametric } from "Features/threedEditor/threedEditorSlice";

import { Box, Paper, Switch, Typography } from "@mui/material";

import SectionTransformToolHelper from "Features/annotationTransform/components/SectionTransformToolHelper";
import BadgeSpaceCommit from "Features/smartDetect/components/BadgeSpaceCommit";

const SHORTCUTS = [{ key: "Esc", label: "Quitter sans modifier" }];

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
// found, the « Transformer en mesh… » option and the « Espace » badge, which
// pulses green while a curve is waiting to be drawn — the look of the
// « Détection auto. » card (CardSmartDetect).
// ---------------------------------------------------------------------------

export default function SectionIntersectHelper() {
  const dispatch = useDispatch();

  // strings

  const optionS =
    "Transformer en mesh les objets 3D paramétriques (révolution, extrusion…)";
  const commitS = "Tracer l'intersection";
  const titleS = "Intersection";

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

  // render

  return (
    <SectionTransformToolHelper
      hint={getHint(summary, convertParametric)}
      shortcuts={SHORTCUTS}
    >
      {/* Same card as « Détection auto. » (CardSmartDetect). */}
      <Paper
        variant="outlined"
        sx={{ p: 1, borderRadius: 1, bgcolor: "background.paper" }}
      >
        <Typography
          variant="caption"
          sx={{
            display: "block",
            fontWeight: 700,
            fontSize: "0.7rem",
            textTransform: "uppercase",
            color: "text.secondary",
            letterSpacing: 0.5,
            mb: 0.5,
          }}
        >
          {titleS}
        </Typography>
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 1,
            px: 0.5,
            py: 0.25,
          }}
        >
          <Typography variant="body2" sx={{ flex: 1 }}>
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
            sx={{ display: "block", px: 0.5, color: "text.secondary" }}
          >
            {note}
          </Typography>
        ))}
        <Box
          sx={{
            mt: 0.5,
            px: 0.5,
            display: "flex",
            alignItems: "center",
            gap: 1,
          }}
        >
          <Typography variant="body2" sx={{ flex: 1 }}>
            {commitS}
          </Typography>
          <BadgeSpaceCommit active={canCommit} />
        </Box>
      </Paper>
    </SectionTransformToolHelper>
  );
}
