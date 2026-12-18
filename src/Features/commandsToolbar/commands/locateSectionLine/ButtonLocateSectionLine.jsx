import { useState } from "react";

import { useDispatch } from "react-redux";

import { ListItemIcon, ListItemText, Menu, MenuItem } from "@mui/material";

import CommandButton from "../../components/CommandButton";
import IconSectionLine from "Features/icons/IconSectionLine";

import useBaseMapLinksOfScope from "Features/baseMapLinks/hooks/useBaseMapLinksOfScope";
import {
  startLocateBaseMapLink,
  stopBaseMapLinkTools,
} from "Features/baseMapLinks/utils/startBaseMapLinkTools";

const DEFAULT_COLOR = "#1976d2";

// Button of « Localiser un trait de coupe »: picks the section mark to
// locate on the VERTICAL base map being displayed, then arms the two-click
// locate draw (startLocateBaseMapLink — anchor, then direction).
// - armed: a click disarms;
// - a single locatable mark in the scope: a click arms it at once;
// - several marks (or none): a click opens the menu of the scope's marks
//   (label, plan it was drawn on, where it is located).
// The marks are only queried while the command is enabled (vertical base
// map, Fonds de plan / Dessin module).
export default function ButtonLocateSectionLine({
  command,
  ctx,
  state,
  hotkeyLabel,
}) {
  const dispatch = useDispatch();

  // strings

  const defaultLabelS = "Coupe";
  const noMarkS = "Aucun trait de coupe";
  const noMarkHintS = "Dessinez-en un sur une vue en plan";
  const noScaleS = "Le plan d'origine n'a pas d'échelle";
  const locatedHereS = "repéré ici, à repositionner";
  const locatedOnS = (name) => `repéré sur « ${name} », à déplacer ici`;

  // state

  const [anchorEl, setAnchorEl] = useState(null);

  // data

  const isArmed = Boolean(state?.active);
  const items = useBaseMapLinksOfScope({
    enabled: Boolean(state?.enabled) && !isArmed,
  });

  // helpers

  const open = Boolean(anchorEl);
  const baseMapId = ctx?.baseMap?.id;
  const locatableItems = items.filter((item) => item.lengthM > 0);

  function getSecondary({ clone, planBaseMap, locatedBaseMap, lengthM }) {
    const planName = planBaseMap?.name ?? "";
    if (!(lengthM > 0)) return `${planName} — ${noScaleS}`;
    if (!clone) return planName;
    return clone.baseMapId === baseMapId
      ? `${planName} — ${locatedHereS}`
      : `${planName} — ${locatedOnS(locatedBaseMap?.name ?? "…")}`;
  }

  // handlers

  function handleClose() {
    setAnchorEl(null);
  }

  function arm({ link, lengthM }) {
    handleClose();
    startLocateBaseMapLink(dispatch, link, { lengthM });
  }

  function handleClick(event, anchor) {
    if (isArmed) {
      stopBaseMapLinkTools(dispatch);
      return;
    }
    if (items.length === 1 && locatableItems.length === 1) {
      arm(locatableItems[0]);
      return;
    }
    setAnchorEl(anchor);
  }

  // render

  return (
    <>
      <CommandButton
        commandKey={command.key}
        label={command.label}
        Icon={command.Icon}
        hotkeyLabel={hotkeyLabel}
        state={state}
        onClick={handleClick}
      />
      <Menu
        open={open}
        anchorEl={anchorEl}
        onClose={handleClose}
        slotProps={{ list: { dense: true } }}
      >
        {items.length === 0 && (
          <MenuItem disabled>
            <ListItemText primary={noMarkS} secondary={noMarkHintS} />
          </MenuItem>
        )}
        {items.map((item) => (
          <MenuItem
            key={item.link.id}
            disabled={!(item.lengthM > 0)}
            onClick={() => arm(item)}
          >
            <ListItemIcon
              sx={{ color: item.link.strokeColor ?? DEFAULT_COLOR }}
            >
              <IconSectionLine fontSize="small" />
            </ListItemIcon>
            <ListItemText
              primary={item.link.label || defaultLabelS}
              secondary={getSecondary(item)}
            />
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}
