import { useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";

import { setLinkButtonMode } from "../businessObjectsSlice";

import {
  Box,
  Button,
  IconButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Tooltip,
} from "@mui/material";
import {
  Add,
  ArrowDropDown,
  Category,
  FormatPaint,
  Remove,
  Timeline,
} from "@mui/icons-material";

import { LINK_TOOL } from "../utils/linkToolSelectors";

// Link tools, from the widest to the most precise.
const TOOLS = [
  {
    key: LINK_TOOL.TEMPLATE,
    label: "Par gabarit",
    Icon: Category,
    helper:
      "Toutes les annotations du gabarit dans le scope, présentes et futures",
    excludeHelper: "Cliquez une annotation pour délier son gabarit",
  },
  {
    key: LINK_TOOL.ANNOTATION,
    label: "Par annotation",
    Icon: Timeline,
    helper: "Cliquez les annotations à lier sur le plan",
    excludeHelper: "Cliquez les annotations d'un gabarit lié à exclure",
  },
  {
    key: LINK_TOOL.PART,
    label: "Pinceau (face / arête)",
    Icon: FormatPaint,
    helper: "Cliquez les faces ou les arêtes d'annotations à lier",
    excludeHelper:
      "Cliquez les faces ou les arêtes d'annotations liées à exclure",
  },
];

// "Relier" button of the "Quantités" tab: the tools that define which
// annotations feed the object — by template, by annotation, by face / edge
// (brush) —, each one in an inclusion and an exclusion flavour. The main part
// runs the current tool in inclusion; the arrow opens the menu: a row runs
// its tool in inclusion, its « − » button in exclusion. The tool picked last
// becomes the main action for the session (businessObjects.linkButtonMode).
// onRun(tool, mode): tool = LINK_TOOL key, mode = "LINK" | "EXCLUDE".
export default function MenuBusinessObjectLinkTools({ onRun }) {
  const dispatch = useDispatch();

  // strings

  const menuS = "Choisir l'outil de liaison";
  const linkS = "Relier";
  const includeS = "Inclure";
  const excludeS = "Exclure";

  // data

  const mode = useSelector((s) => s.businessObjects.linkButtonMode);
  const tool = TOOLS.find((t) => t.key === mode) ?? TOOLS[0];

  // state

  const rootRef = useRef(null);
  const [open, setOpen] = useState(false);

  // handlers

  function handleSelect(key, linkMode) {
    setOpen(false);
    dispatch(setLinkButtonMode(key));
    onRun(key, linkMode);
  }

  // render

  return (
    <Box ref={rootRef} sx={{ display: "flex" }}>
      <Tooltip title={tool.helper} placement="top" arrow>
        <Button
          size="small"
          variant="outlined"
          color="inherit"
          startIcon={<tool.Icon fontSize="small" />}
          onClick={() => onRun(tool.key, "LINK")}
          sx={{
            flex: 1,
            minWidth: 0,
            textTransform: "none",
            borderTopRightRadius: 0,
            borderBottomRightRadius: 0,
          }}
        >
          {`${linkS} — ${tool.label.toLowerCase()}`}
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
        {TOOLS.map(({ key, label, Icon, helper, excludeHelper }) => (
          <MenuItem
            key={key}
            selected={key === tool.key}
            onClick={() => handleSelect(key, "LINK")}
            sx={{ gap: 1 }}
          >
            <ListItemIcon sx={{ minWidth: 0 }}>
              <Icon fontSize="small" />
            </ListItemIcon>
            <ListItemText
              primary={label}
              secondary={helper}
              slotProps={{
                primary: { variant: "body2" },
                secondary: { variant: "caption" },
              }}
            />
            <Tooltip title={`${includeS} — ${helper}`} arrow>
              <IconButton
                size="small"
                aria-label={`${includeS} ${label}`}
                onClick={(e) => {
                  e.stopPropagation();
                  handleSelect(key, "LINK");
                }}
              >
                <Add fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title={`${excludeS} — ${excludeHelper}`} arrow>
              <IconButton
                size="small"
                aria-label={`${excludeS} ${label}`}
                onClick={(e) => {
                  e.stopPropagation();
                  handleSelect(key, "EXCLUDE");
                }}
              >
                <Remove fontSize="small" />
              </IconButton>
            </Tooltip>
          </MenuItem>
        ))}
      </Menu>
    </Box>
  );
}
