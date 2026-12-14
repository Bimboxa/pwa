import { useDispatch } from "react-redux";

import { setLinkingBusinessObjectId } from "../businessObjectsSlice";
import { setToaster } from "Features/layout/layoutSlice";

import { Box, Chip, IconButton, Tooltip, Typography } from "@mui/material";
import { DeleteOutline, FormatPaint } from "@mui/icons-material";

import db from "App/db/db";
import { withUndoGroup } from "App/db/undoManager";

import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";

import useBusinessObjectPartLinks from "../hooks/useBusinessObjectPartLinks";

import formatBusinessObjectNumber from "../utils/formatBusinessObjectNumber";
import { PART_LINK_MODE } from "../utils/businessObjectPartLinks";

const CHIP_SX = {
  height: 18,
  fontSize: "0.65rem",
  "& .MuiChip-label": { px: 0.75 },
};

const GROUPS = [
  {
    key: "INCLUDE:FACE",
    mode: PART_LINK_MODE.INCLUDE,
    partType: "FACE",
    one: "face incluse",
    many: "faces incluses",
    sign: "+",
  },
  {
    key: "INCLUDE:EDGE",
    mode: PART_LINK_MODE.INCLUDE,
    partType: "EDGE",
    one: "arête incluse",
    many: "arêtes incluses",
    sign: "+",
  },
  {
    key: "EXCLUDE:FACE",
    mode: PART_LINK_MODE.EXCLUDE,
    partType: "FACE",
    one: "face exclue",
    many: "faces exclues",
    sign: "−",
  },
  {
    key: "EXCLUDE:EDGE",
    mode: PART_LINK_MODE.EXCLUDE,
    partType: "EDGE",
    one: "arête exclue",
    many: "arêtes exclues",
    sign: "−",
  },
];

// "Quantités" tab: the faces (partType "FACE") or the edges ("EDGE") of
// annotations linked to the object with the brush or the "Sélection" tool
// ("Lien par partie", utils/businessObjectPartLinks) — one line per flavour
// (included / excluded) with its count and measure (m² / ml), the parts lost
// by their host flagged "à vérifier" (not counted), a button to arm the
// brush on the line's flavour and one to remove its links. `emptyLabel` is
// shown while the object has no part link of that type.
// The measures are the raw ones of the parts; the object's quantity applies
// the precedence rule and the template formulas (computeBusinessObjectQties).
export default function SectionBusinessObjectPartLinks({
  businessObject,
  partType,
  emptyLabel,
}) {
  const dispatch = useDispatch();

  // strings

  const toCheckS = "à vérifier";
  const toCheckTitleS =
    "La face ou l'arête n'a pas été retrouvée sur son annotation : elle n'est pas comptée";
  const brushS = "Reprendre le pinceau sur ces parties";
  const removeS = "Retirer ces liens";

  // data

  const parts = useBusinessObjectPartLinks({
    businessObjectId: businessObject?.id,
    enabled: Boolean(businessObject?.id),
  });

  // helpers

  const groups = GROUPS.filter(
    (group) => !partType || group.partType === partType
  )
    .map((group) => {
      const items = parts.filter(
        (part) => part.mode === group.mode && part.partType === group.partType
      );
      const counted = items.filter((part) => part.counted);
      const isFace = group.partType === "FACE";
      const total = counted.reduce(
        (sum, part) => sum + (isFace ? part.surface : part.length),
        0
      );
      return {
        ...group,
        items,
        orphanCount: items.filter((part) => part.isOrphan).length,
        measureS: `${group.sign} ${formatBusinessObjectNumber(total)} ${
          isFace ? "m²" : "ml"
        }`,
      };
    })
    .filter((group) => group.items.length > 0);

  // handlers

  function handleBrush(group) {
    dispatch(
      setLinkingBusinessObjectId({
        id: businessObject.id,
        mode: group.mode === PART_LINK_MODE.EXCLUDE ? "EXCLUDE" : "LINK",
        tool: "PART",
        partType: group.partType,
      })
    );
  }

  async function handleRemove(group) {
    try {
      const ids = group.items.map((part) => part.id);
      await withUndoGroup(() => db.meshPaints.bulkDelete(ids));
    } catch (error) {
      console.error("[businessObjects] remove part links", error);
      dispatch(
        setToaster({ message: error?.message ?? `${error}`, isError: true })
      );
    }
  }

  // render

  if (!businessObject) return null;
  if (groups.length === 0) {
    return emptyLabel ? (
      <Typography variant="body2" color="text.secondary">
        {emptyLabel}
      </Typography>
    ) : null;
  }

  return (
    <WhiteSectionGeneric>
      {groups.map((group) => (
        <Box
          key={group.key}
          sx={{ display: "flex", alignItems: "center", gap: 0.75, minWidth: 0 }}
        >
          <Typography variant="caption" noWrap sx={{ flex: 1, minWidth: 0 }}>
            {`${group.items.length} ${
              group.items.length > 1 ? group.many : group.one
            }`}
          </Typography>
          {group.orphanCount > 0 && (
            <Tooltip title={toCheckTitleS} arrow>
              <Chip
                size="small"
                color="warning"
                variant="outlined"
                label={`${group.orphanCount} ${toCheckS}`}
                sx={CHIP_SX}
              />
            </Tooltip>
          )}
          <Typography variant="caption" sx={{ fontWeight: 600 }} noWrap>
            {group.measureS}
          </Typography>
          <Tooltip title={brushS} arrow>
            <IconButton size="small" onClick={() => handleBrush(group)}>
              <FormatPaint sx={{ fontSize: 16 }} />
            </IconButton>
          </Tooltip>
          <Tooltip title={removeS} arrow>
            <IconButton size="small" onClick={() => handleRemove(group)}>
              <DeleteOutline sx={{ fontSize: 16 }} />
            </IconButton>
          </Tooltip>
        </Box>
      ))}
    </WhiteSectionGeneric>
  );
}
