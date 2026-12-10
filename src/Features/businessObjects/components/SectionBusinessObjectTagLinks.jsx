import { Box, Button, Typography } from "@mui/material";

import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";
import WhiteSectionTitle from "Features/form/components/WhiteSectionTitle";

import { getTagLinks } from "../utils/tagLinks";

// "Configuration par tag" card of the "Quantités" tab: number of tags linked
// to the object (businessObject.tagLinks), "Mettre à jour les liens" (turns
// the tag links into template links, see getTagLinksPatch) and "Voir le
// détail" (opens PanelBusinessObjectTagLinks).
export default function SectionBusinessObjectTagLinks({
  businessObject,
  onSync,
  onOpen,
}) {
  // strings

  const titleS = "Configuration par tag";
  const noneS = "Aucun tag lié";
  const syncS = "Mettre à jour les liens";
  const openS = "Voir le détail";

  // helpers

  const count = getTagLinks(businessObject).length;
  const countS =
    count === 0
      ? noneS
      : `${count} tag${count > 1 ? "s" : ""} relié${count > 1 ? "s" : ""}`;

  // render

  return (
    <WhiteSectionGeneric>
      <WhiteSectionTitle>{titleS}</WhiteSectionTitle>
      <Typography
        variant="body2"
        color={count === 0 ? "text.secondary" : "text.primary"}
        sx={{ mt: 0.5, fontWeight: count === 0 ? 400 : 600 }}
      >
        {countS}
      </Typography>
      <Box sx={{ display: "flex", gap: 1, mt: 1 }}>
        <Button
          size="small"
          variant="outlined"
          color="inherit"
          disabled={count === 0}
          onClick={onSync}
          sx={{ flex: 1, minWidth: 0, textTransform: "none" }}
        >
          {syncS}
        </Button>
        <Button
          size="small"
          variant="outlined"
          color="inherit"
          onClick={onOpen}
          sx={{ flex: 1, minWidth: 0, textTransform: "none" }}
        >
          {openS}
        </Button>
      </Box>
    </WhiteSectionGeneric>
  );
}
