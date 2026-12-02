import { Box, Typography } from "@mui/material";

import FieldAnnotationLabel from "Features/annotations/components/FieldAnnotationLabel";
import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";

import FieldOffsetZoneOffset from "./FieldOffsetZoneOffset";
import useOffsetZoneActions from "../hooks/useOffsetZoneActions";

// Properties of an offset zone ("zone décalée") — replaces the standard
// annotation properties, which are template-centric and mean nothing for
// this mask of the base map. Content: its name, its shift along the normal of
// the base map and the number of annotations it carries.
export default function SectionOffsetZoneProperties({ annotation }) {
  // strings

  const offsetHelperS =
    "Distance, le long de la normale du fond de plan, dont l'image de la zone et ses annotations sont décalées en 3D.";
  const noMemberS = "Aucune annotation dans cette zone.";

  // data

  const actions = useOffsetZoneActions(annotation);

  // helpers

  const membersS =
    actions.memberCount === 1
      ? "1 annotation dans cette zone"
      : `${actions.memberCount} annotations dans cette zone`;

  // render

  return (
    <Box
      sx={{ width: 1, p: 1, gap: 1, display: "flex", flexDirection: "column" }}
    >
      <FieldAnnotationLabel annotation={annotation} />

      <WhiteSectionGeneric>
        <FieldOffsetZoneOffset
          value={actions.zoneOffset}
          onCommit={actions.commitOffset}
        />
        <Typography
          variant="caption"
          color="text.secondary"
          sx={{ display: "block", mt: 0.5 }}
        >
          {offsetHelperS}
        </Typography>
      </WhiteSectionGeneric>

      <WhiteSectionGeneric>
        <Typography variant="caption" color="text.secondary">
          {actions.memberCount > 0 ? membersS : noMemberS}
        </Typography>
      </WhiteSectionGeneric>
    </Box>
  );
}
