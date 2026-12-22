import { Box, ListItem, Typography } from "@mui/material";

// Header row of « Ventiler par liste d'annotations » in the business-objects
// tree: the name of an annotation listing, above the copy of the tree reading
// its quantities in that listing. A title band, numbered like the other rows
// when the listing shows numbers; display only.

// same metrics as BusinessObjectTreeItem
const FIRST_LINE_HEIGHT = 24;
const NUMBER_CHAR_WIDTH = 7.25;
const NUMBER_PADDING = 4;
const NUMBER_MIN_WIDTH = 44;

export default function BusinessObjectAnnotationListingHeaderItem({
  label,
  // the listing shows a number / code column
  showCodes = false,
  // the numbers are computed from the tree position (else: stored codes,
  // the header has none)
  hasAutoNumbering = false,
  numberChars = 0,
  displayMeta,
}) {
  // helpers

  const numberWidth = Math.max(
    NUMBER_MIN_WIDTH,
    Math.ceil(numberChars * NUMBER_CHAR_WIDTH) + 2 * NUMBER_PADDING
  );

  // render

  return (
    <ListItem
      divider
      sx={{
        alignItems: "flex-start",
        gap: 1,
        py: 0.5,
        pl: showCodes ? 1.5 : 2,
        pr: 1.5,
        bgcolor: "grey.200",
      }}
    >
      {showCodes && (
        <Box
          sx={{
            display: "flex",
            justifyContent: "flex-end",
            width: numberWidth,
            flexShrink: 0,
          }}
        >
          <Typography
            variant="caption"
            sx={{
              fontFamily: "monospace",
              lineHeight: `${FIRST_LINE_HEIGHT}px`,
              fontWeight: 700,
              whiteSpace: "nowrap",
            }}
          >
            {hasAutoNumbering ? displayMeta?.number : ""}
          </Typography>
        </Box>
      )}
      <Typography
        variant="body2"
        sx={{
          flex: 1,
          minWidth: 0,
          fontWeight: 700,
          lineHeight: `${FIRST_LINE_HEIGHT}px`,
        }}
      >
        {label}
      </Typography>
    </ListItem>
  );
}
