import { useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";

import { setLinkButtonMode } from "../businessObjectsSlice";

import {
  Box,
  Button,
  ListItemText,
  Menu,
  MenuItem,
  Tooltip,
} from "@mui/material";
import { Add, ArrowDropDown } from "@mui/icons-material";

const OPTIONS = [
  {
    key: "TEMPLATE",
    label: "Relier par gabarit",
    helper:
      "Toutes les annotations du gabarit dans le scope, présentes et futures",
  },
  {
    key: "ANNOTATION",
    label: "Relier par annotation",
    helper: "Cliquez les annotations à lier sur le plan (mode liaison)",
  },
];

// "Relier" split button of the "Quantités" tab: the main part runs the
// current link mode, the arrow opens the menu of the modes — picking one
// runs it and makes it the main action for the session
// (businessObjects.linkButtonMode, "Relier par gabarit" by default).
// onLinkByTemplate: opens the template picker; onLinkByAnnotation: arms the
// picking mode.
export default function SplitButtonLinkBusinessObject({
  onLinkByTemplate,
  onLinkByAnnotation,
}) {
  const dispatch = useDispatch();

  // strings

  const menuS = "Choisir le mode de liaison";

  // data

  const mode = useSelector((s) => s.businessObjects.linkButtonMode);
  const option = OPTIONS.find((o) => o.key === mode) ?? OPTIONS[0];

  // state

  const rootRef = useRef(null);
  const [open, setOpen] = useState(false);

  // handlers

  function run(key) {
    if (key === "ANNOTATION") onLinkByAnnotation();
    else onLinkByTemplate();
  }

  function handleSelect(key) {
    setOpen(false);
    dispatch(setLinkButtonMode(key));
    run(key);
  }

  // render

  return (
    <Box ref={rootRef} sx={{ display: "flex" }}>
      <Tooltip title={option.helper} placement="top" arrow>
        <Button
          size="small"
          variant="outlined"
          color="inherit"
          startIcon={<Add fontSize="small" />}
          onClick={() => run(option.key)}
          sx={{
            flex: 1,
            minWidth: 0,
            textTransform: "none",
            borderTopRightRadius: 0,
            borderBottomRightRadius: 0,
          }}
        >
          {option.label}
        </Button>
      </Tooltip>
      <Tooltip title={menuS} placement="top" arrow>
        <Button
          size="small"
          variant="outlined"
          color="inherit"
          aria-label={menuS}
          onClick={() => setOpen(true)}
          sx={{
            minWidth: 0,
            px: 0.5,
            ml: "-1px",
            borderTopLeftRadius: 0,
            borderBottomLeftRadius: 0,
          }}
        >
          <ArrowDropDown fontSize="small" />
        </Button>
      </Tooltip>
      <Menu
        open={open}
        anchorEl={rootRef.current}
        onClose={() => setOpen(false)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
      >
        {OPTIONS.map(({ key, label, helper }) => (
          <MenuItem
            key={key}
            selected={key === option.key}
            onClick={() => handleSelect(key)}
          >
            <ListItemText
              primary={label}
              secondary={helper}
              slotProps={{
                primary: { variant: "body2" },
                secondary: { variant: "caption" },
              }}
            />
          </MenuItem>
        ))}
      </Menu>
    </Box>
  );
}
