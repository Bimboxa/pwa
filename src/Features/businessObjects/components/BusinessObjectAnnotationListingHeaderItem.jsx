import { useState } from "react";

import { Avatar, Box, ListItem, Typography } from "@mui/material";

import AvatarListing from "Features/listings/components/AvatarListing";
import SoloIconToggle from "Features/mapEditor/components/SoloIconToggle";

// Header row of « Ventiler par liste d'annotations » in the business-objects
// tree: an annotation listing, above the copy of the tree reading its
// quantities in that listing. A title band laid out on the columns of the
// rows under it (BusinessObjectTreeItem): the listing avatar in the swatch
// cell, the number in the number column, the name on the labels. The avatar
// (the number when there is no swatch column) is the SOLO toggle: the
// editors only show the annotations of that annotation listing feeding the
// objects of the tree.

// same metrics as BusinessObjectTreeItem
const FIRST_LINE_HEIGHT = 24;
const LABEL_LINE_HEIGHT = 20;
const NUMBER_CHAR_WIDTH = 7.25;
const NUMBER_PADDING = 4;
const NUMBER_MIN_WIDTH = 44;
const SWATCH_SLOT_WIDTH = 24;
const SWATCH_NUMBER_GAP = 4;
const DRAG_HANDLE_WIDTH = 14;
const AVATAR_SIZE = 20;

export default function BusinessObjectAnnotationListingHeaderItem({
  label,
  // the annotation listing (avatar), null for the annotations without one
  annotationListing = null,
  // the rows have a drag handle column (not in read-only trees)
  readOnly = false,
  // the listing shows a number / code column
  showCodes = false,
  // …with a swatch cell at its left (legend-style types)
  hasCodeSwatchColumn = false,
  // the numbers are computed from the tree position (else: stored codes,
  // the header has none)
  hasAutoNumbering = false,
  numberChars = 0,
  displayMeta,
  isSolo = false,
  onToggleSolo,
}) {
  // strings

  const soloS = isSolo ? "Tout afficher" : `Afficher uniquement « ${label} »`;

  // state

  const [isHovered, setIsHovered] = useState(false);

  // helpers

  const numberWidth = Math.max(
    hasCodeSwatchColumn ? 0 : NUMBER_MIN_WIDTH,
    Math.ceil(numberChars * NUMBER_CHAR_WIDTH) + 2 * NUMBER_PADDING
  );

  // render

  const soloProps = {
    isSolo,
    isRowHovered: isHovered,
    onToggle: onToggleSolo,
    title: soloS,
    size: FIRST_LINE_HEIGHT,
  };

  const avatar = annotationListing ? (
    <AvatarListing
      listing={annotationListing}
      size={AVATAR_SIZE}
      variant="selected"
    />
  ) : (
    <Avatar
      sx={{
        width: AVATAR_SIZE,
        height: AVATAR_SIZE,
        fontSize: 10,
        fontWeight: 700,
        bgcolor: "grey.400",
      }}
    >
      –
    </Avatar>
  );

  const numberText = (
    <Typography
      variant="caption"
      sx={{
        ...(hasCodeSwatchColumn && { px: `${NUMBER_PADDING}px` }),
        fontFamily: "monospace",
        lineHeight: `${FIRST_LINE_HEIGHT}px`,
        fontWeight: 700,
        whiteSpace: "nowrap",
      }}
    >
      {hasAutoNumbering ? displayMeta?.number : ""}
    </Typography>
  );

  const slot = !showCodes ? (
    <SoloIconToggle {...soloProps} width={SWATCH_SLOT_WIDTH}>
      {avatar}
    </SoloIconToggle>
  ) : hasCodeSwatchColumn ? (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        gap: `${SWATCH_NUMBER_GAP}px`,
        height: FIRST_LINE_HEIGHT,
        flexShrink: 0,
      }}
    >
      <SoloIconToggle {...soloProps} width={SWATCH_SLOT_WIDTH}>
        {avatar}
      </SoloIconToggle>
      <Box
        sx={{
          display: "flex",
          justifyContent: "flex-end",
          width: numberWidth,
          flexShrink: 0,
        }}
      >
        {numberText}
      </Box>
    </Box>
  ) : (
    <SoloIconToggle {...soloProps} width={numberWidth} justify="flex-end">
      {numberText}
    </SoloIconToggle>
  );

  return (
    <ListItem
      divider
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      sx={{
        alignItems: "flex-start",
        pl: showCodes ? 1.5 : 2,
        pr: 1.5,
        bgcolor: "grey.200",
      }}
    >
      {/* drag handle column of the rows */}
      {!readOnly && (
        <Box
          sx={{ width: DRAG_HANDLE_WIDTH, ml: -1.5, mr: 0.5, flexShrink: 0 }}
        />
      )}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          height: FIRST_LINE_HEIGHT,
          flexShrink: 0,
          mr: 1,
        }}
      >
        {slot}
      </Box>
      {/* no swatch cell: the avatar sits before the name */}
      {showCodes && !hasCodeSwatchColumn && (
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            height: FIRST_LINE_HEIGHT,
            flexShrink: 0,
            mr: 1,
          }}
        >
          {avatar}
        </Box>
      )}
      <Typography
        variant="body2"
        sx={{
          flex: 1,
          minWidth: 0,
          fontWeight: 700,
          lineHeight: `${LABEL_LINE_HEIGHT}px`,
          pt: `${(FIRST_LINE_HEIGHT - LABEL_LINE_HEIGHT) / 2}px`,
          overflowWrap: "anywhere",
        }}
      >
        {label}
      </Typography>
    </ListItem>
  );
}
