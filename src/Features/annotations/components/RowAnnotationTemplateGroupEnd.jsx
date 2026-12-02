import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

import { Box, Typography } from "@mui/material";

// ---------------------------------------------------------------------------
// RowAnnotationTemplateGroupEnd — end bound of a template group (item of
// buildAnnotationTemplateGroupItems). Sortable but not draggable: a template
// dropped before it joins the group, after it stays out.
// - line shown when an ungrouped template follows, and for every group while
//   a template is dragged (the bounds become visible);
// - empty group: drop hint.
// The height never changes with the drag state (dnd-kit measures the rows
// when the drag starts).
// ---------------------------------------------------------------------------

export default function RowAnnotationTemplateGroupEnd({
  item,
  pl = 3,
  mx = 3,
  // a template is being dragged
  highlight = false,
  // drop hint of an empty group
  showEmptyHint = true,
}) {
  // strings

  const emptyS = "Glisser un gabarit ici";

  // data

  const { setNodeRef, transform, transition } = useSortable({ id: item.id });

  // helpers

  const showHint = item.isEmpty && showEmptyHint;
  const showLine = item.showDivider || highlight;

  // render

  return (
    <Box
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
    >
      {showHint && (
        <Typography
          variant="caption"
          sx={{
            display: "block",
            pl,
            py: 0.5,
            fontStyle: "italic",
            color: highlight ? "secondary.main" : "text.disabled",
          }}
        >
          {emptyS}
        </Typography>
      )}
      <Box sx={{ mx, height: 9, display: "flex", alignItems: "center" }}>
        <Box
          sx={{
            width: 1,
            borderTop: highlight ? "1px dashed" : "1px solid",
            borderColor: showLine
              ? highlight
                ? "secondary.main"
                : "divider"
              : "transparent",
          }}
        />
      </Box>
    </Box>
  );
}
