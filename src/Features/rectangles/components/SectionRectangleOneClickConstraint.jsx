import { useSelector } from "react-redux";

import { Box } from "@mui/material";

import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";
import ConstraintValueChip from "Features/mapEditor/components/ConstraintValueChip";
import ConstraintShortcutRow from "Features/mapEditor/components/ConstraintShortcutRow";

import getRectangleSizeLocks from "../utils/getRectangleSizeLocks";
import {
  getRectanglePlacementAnchor,
  getRectangleOneClickSizePx,
} from "../utils/rectanglePlacement";

// ---------------------------------------------------------------------------
// SectionRectangleOneClickConstraint — « Contraintes » body of a RECTANGLE
// annotation placed with the 1-click tool: the X / Y dimensions (typed value,
// else the template one, else the default side — padlock closed when typed
// or locked by the template), the anchor held by the cursor, and the keys.
// Keys handled by InteractionLayer.
// ---------------------------------------------------------------------------

function formatValue(value) {
  return Number.isFinite(value) ? String(Number(value.toFixed(3))) : "—";
}

export default function SectionRectangleOneClickConstraint() {
  // strings

  const anchorS = "Point d'accroche";
  const nextAnchorS = "Changer le point d'accroche";
  const targetS = "Saisir une dimension";
  const validateS = "Valider la saisie";
  const quarterTurnS = "Tourner de 90° (X ↔ Y)";

  // data

  const baseMap = useMainBaseMap();
  const meterByPx = baseMap?.meterByPx;
  const hasScale = Number.isFinite(meterByPx) && meterByPx > 0;
  const unit = hasScale ? "m" : "px";

  const newAnnotation = useSelector((s) => s.annotations.newAnnotation);
  const rectXBuffer = useSelector((s) => s.mapEditor.rectXBuffer);
  const rectYBuffer = useSelector((s) => s.mapEditor.rectYBuffer);
  const rectCurrentAxis = useSelector((s) => s.mapEditor.rectCurrentAxis);
  const anchorKey = useSelector((s) => s.mapEditor.rectPlacementAnchor);

  // helpers

  const { lockedWidth, lockedHeight } = getRectangleSizeLocks(newAnnotation);
  // dimensions placed when nothing is typed (template, else default side)
  const templatePx = getRectangleOneClickSizePx({ newAnnotation, meterByPx });
  const anchor = getRectanglePlacementAnchor(anchorKey);

  // typed buffer (unless locked by the template), else the template value
  function displayOf(buffer, locked, px) {
    if (!locked && buffer.length > 0) return buffer;
    return formatValue(hasScale ? px * meterByPx : px);
  }

  const targetKeys = [
    ...(lockedWidth ? [] : ["X"]),
    ...(lockedHeight ? [] : ["Y"]),
  ];

  // render

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 0.75 }}>
      <ConstraintValueChip
        label="X"
        value={displayOf(rectXBuffer, lockedWidth, templatePx.width)}
        unit={unit}
        locked={lockedWidth || rectXBuffer.length > 0}
        isActive={rectCurrentAxis === "x"}
      />
      <ConstraintValueChip
        label="Y"
        value={displayOf(rectYBuffer, lockedHeight, templatePx.height)}
        unit={unit}
        locked={lockedHeight || rectYBuffer.length > 0}
        isActive={rectCurrentAxis === "y"}
      />
      <ConstraintValueChip
        label={anchorS}
        value={anchor.label}
        lockable={false}
      />
      {targetKeys.length > 0 && (
        <>
          <ConstraintShortcutRow label={targetS} keys={targetKeys} />
          <ConstraintShortcutRow label={validateS} keys={["↵"]} />
        </>
      )}
      <ConstraintShortcutRow label={nextAnchorS} keys={["A"]} />
      <ConstraintShortcutRow label={quarterTurnS} keys={["R"]} />
    </Box>
  );
}
