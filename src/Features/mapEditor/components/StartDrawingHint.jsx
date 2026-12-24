import { useSelector } from "react-redux";
import { useLiveQuery } from "dexie-react-hooks";

import { selectPopperHidden } from "Features/popperMapListings/popperMapListingsSlice";

import useHasNoBaseMap from "Features/baseMaps/hooks/useHasNoBaseMap";
import useReadOnlyScope from "Features/scopes/hooks/useReadOnlyScope";

import { Box, Typography } from "@mui/material";

import db from "App/db/db";

// Message laid over the editors area (2D or 3D editor of the Dessin module)
// while the main base map carries no annotation and no annotations panel is
// displayed (templates popper toggled off, Dessin panel not docked): the
// follow-up of the "no base map" hint (NoBaseMapHint), pointing at the
// drawing commands of the toolbar and at « D » (the « Crayon » command).
// Leaves as soon as a draw is armed or a first annotation exists. Purely
// informative: it never catches the pointer.
// Mounted by SectionViewer where the desktop commands toolbar shows.
export default function StartDrawingHint() {
  // strings

  const beforeS = "Pour commencer à dessiner, choisissez une commande de dessin ou tapez sur";
  const keyS = "D";

  // data

  const isDessinModule = useSelector(
    (s) => s.viewers.selectedViewerKey === "MAP"
  );
  const baseMapId = useSelector((s) => s.mapEditor.selectedBaseMapId);
  const popperHidden = useSelector(selectPopperHidden);
  const leftPanelDocked = useSelector((s) => s.leftPanel.leftPanelDocked);
  const isDrawing = useSelector((s) => Boolean(s.mapEditor.enabledDrawingMode));
  const hasNoBaseMap = useHasNoBaseMap();
  const { isReadOnly } = useReadOnlyScope();

  // helpers

  const candidate =
    isDessinModule &&
    Boolean(baseMapId) &&
    !hasNoBaseMap &&
    popperHidden &&
    !leftPanelDocked &&
    !isDrawing &&
    !isReadOnly;

  // undefined while the query loads (or while the hint is not a candidate):
  // no flash on a base map switch
  const hasNoAnnotation = useLiveQuery(async () => {
    if (!candidate) return undefined;
    const first = await db.annotations
      .where("baseMapId")
      .equals(baseMapId)
      .filter((annotation) => !annotation.deletedAt)
      .first();
    // the base map the answer is about: a stale answer is ignored below
    return { baseMapId, value: !first };
  }, [candidate, baseMapId]);

  // render

  if (!candidate) return null;
  if (hasNoAnnotation?.baseMapId !== baseMapId || !hasNoAnnotation.value) {
    return null;
  }

  return (
    <Box
      data-capture-hide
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
          gap: 0.75,
          px: 2,
          py: 1,
          borderRadius: 2,
          bgcolor: "background.paper",
          boxShadow: 2,
        }}
      >
        <Typography variant="body2" sx={{ fontWeight: 600 }}>
          {beforeS}
        </Typography>
        <Box
          component="kbd"
          sx={{
            px: "5px",
            minWidth: 18,
            height: 18,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            border: "1px solid",
            borderColor: "divider",
            borderBottomWidth: 2,
            borderRadius: "4px",
            bgcolor: "action.hover",
            fontFamily: "inherit",
            fontSize: 11,
            fontWeight: 700,
            lineHeight: 1,
            color: "text.primary",
          }}
        >
          {keyS}
        </Box>
      </Box>
    </Box>
  );
}
