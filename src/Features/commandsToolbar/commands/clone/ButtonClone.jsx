import { useState } from "react";

import getMesh3dPlanAnnotation from "Features/annotationMesh3d/utils/getMesh3dPlanAnnotation";
import getAnnotationColor from "Features/annotations/utils/getAnnotationColor";

import CommandButton from "../../components/CommandButton";
import CloneAnnotationFlow from "./CloneAnnotationFlow";
import MenuCloneAnnotations from "./MenuCloneAnnotations";
import { getTargets } from "../../utils/selectionCommandState";

// Toolbar button of « Dupliquer » (commandsToolbar) + its flow: the single
// annotation flow (menu or wall-piece chooser) or the multi-selection menu.
// The flow (and its templates hooks) is mounted on the first click only and
// keyed on the selection so it resets with it. A 3D mesh is duplicated from
// its plan projection (getMesh3dPlanAnnotation) unless faces / edges are
// selected in 3D; the copy always gets points of its own (the projection
// points are re-minted at every write of the mesh).
export default function ButtonClone({ command, ctx, state, hotkeyLabel }) {
  // state

  const [anchorEl, setAnchorEl] = useState(null);
  const [open, setOpen] = useState(false);
  const [hasOpened, setHasOpened] = useState(false);

  // helpers

  const targets = getTargets(ctx, null, { mesh3dPlan: true });
  const isSingle = ctx.selectedAnnotations.length === 1;
  const mesh3dParts = ctx.mesh3dParts ?? null;
  const fromMesh3dPlan =
    Boolean(ctx.selectedAnnotation?.isMesh3d) && !mesh3dParts;
  const singleAnnotation = fromMesh3dPlan
    ? getMesh3dPlanAnnotation(ctx.selectedAnnotation)
    : ctx.selectedAnnotation;
  // Sources whose copy always gets points of its own: the plan projection
  // of a mesh, and the read-only footprints (annotations of another base
  // map shown on this one: their points belong to that base map).
  const isFootprint = Boolean(ctx.selectedAnnotation?.isForeignFootprint);
  const mesh3dPlanIds = ctx.selectedAnnotations
    .filter((a) => a.isMesh3d || a.isForeignFootprint)
    .map((a) => a.id);
  const selectionKey = ctx.selectedAnnotationIds.join("|");

  // handlers

  function handleOpen(event, anchor) {
    setAnchorEl(anchor);
    setHasOpened(true);
    setOpen(true);
  }

  // render

  return (
    <>
      <CommandButton
        commandKey={command.key}
        label={command.label}
        Icon={command.Icon}
        hotkeyLabel={hotkeyLabel}
        state={{ ...state, active: open }}
        onClick={handleOpen}
      />
      {hasOpened && isSingle && singleAnnotation && (
        <CloneAnnotationFlow
          key={selectionKey}
          open={open}
          onClose={() => setOpen(false)}
          anchorEl={anchorEl}
          accentColor={getAnnotationColor(ctx.selectedAnnotation) || "#6366F1"}
          selectedAnnotation={singleAnnotation}
          selectedPart={fromMesh3dPlan ? null : ctx.selectedPart}
          mesh3dParts={mesh3dParts}
          ownPointsOnly={fromMesh3dPlan || isFootprint}
        />
      )}
      {hasOpened && !isSingle && targets.length > 0 && (
        <MenuCloneAnnotations
          key={selectionKey}
          open={open}
          onClose={() => setOpen(false)}
          anchorEl={anchorEl}
          annotations={targets}
          ownPointsAnnotationIds={mesh3dPlanIds}
        />
      )}
    </>
  );
}
