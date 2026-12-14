import { useState } from "react";
import { useDispatch, useSelector, useStore } from "react-redux";

import {
  setLinkingBusinessObjectId,
  setLinkToolKey,
} from "../businessObjectsSlice";

import {
  Box,
  ButtonBase,
  IconButton,
  ListItemIcon,
  ListItemText,
  ListSubheader,
  Menu,
  MenuItem,
  Tooltip,
  Typography,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import { KeyboardArrowDown } from "@mui/icons-material";

import linkSelectionToBusinessObjectService from "../services/linkSelectionToBusinessObjectService";
import { LINK_TOOLS, getLinkToolByKey } from "../constants/linkTools";
import { getLinkToolKey } from "../utils/linkToolSelectors";

// Icon of a link tool; an exclusion tool carries a « − » badge.
function LinkToolIcon({ tool, fontSize = 16 }) {
  const { Icon } = tool;
  if (!tool.isExclusion || tool.hasOwnBadge) return <Icon sx={{ fontSize }} />;
  return (
    <Box sx={{ position: "relative", display: "flex", lineHeight: 0 }}>
      <Icon sx={{ fontSize }} />
      <Box
        sx={{
          position: "absolute",
          right: -3,
          bottom: -3,
          width: 9,
          height: 9,
          borderRadius: "50%",
          bgcolor: "background.paper",
          border: "1px solid currentColor",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 9,
          fontWeight: 700,
          lineHeight: 1,
        }}
      >
        −
      </Box>
    </Box>
  );
}

// Link tool button of a business object row — same pattern as the drawing
// tool button of an annotation template in PopperMapListings:
// - the main button shows the tool picked last (businessObjects.linkToolKey,
//   kept for the session and shared by every row) and arms the picking mode
//   on the object with it; a click while the object is armed leaves the mode;
// - the small arrow next to it opens the list of the tools (by template, by
//   annotation, brush on faces / edges; inclusion then exclusion): picking
//   one arms it and makes it the row's tool. The "Sélection" tools arm
//   nothing: they link / exclude at once what is selected in the editor.
// While the object is armed, the button shows the tool actually armed (it
// may have been changed from the helper of the picking mode).
export default function ButtonBusinessObjectLinkTool({ businessObject }) {
  const dispatch = useDispatch();
  const store = useStore();

  // strings

  const exitS = "Quitter le mode liaison";
  const menuS = "Changer d'outil de liaison";
  const includeS = "Inclure";
  const excludeS = "Exclure";

  // data

  const lastToolKey = useSelector((s) => s.businessObjects.linkToolKey);
  const isArmed = useSelector(
    (s) => s.businessObjects.linkingBusinessObjectId === businessObject.id
  );
  const armedToolKey = useSelector((s) =>
    s.businessObjects.linkingBusinessObjectId === businessObject.id
      ? getLinkToolKey({
          mode: s.businessObjects.linkingMode,
          byTemplate: s.businessObjects.linkingByTemplate,
          partType: s.businessObjects.linkingPartType,
        })
      : null
  );

  // state

  const [menuAnchor, setMenuAnchor] = useState(null);

  // helpers

  const tool = getLinkToolByKey(armedToolKey ?? lastToolKey);
  const isOn = isArmed || Boolean(menuAnchor);
  const stop = (e) => e.stopPropagation();

  // handlers

  function arm(next) {
    dispatch(setLinkToolKey(next.key));
    // "Sélection": applied at once to what is selected, nothing is armed
    if (next.isAction) {
      if (isArmed) dispatch(setLinkingBusinessObjectId(null));
      linkSelectionToBusinessObjectService({
        getState: store.getState,
        dispatch,
        businessObjectId: businessObject.id,
        mode: next.mode,
      });
      return;
    }
    dispatch(
      setLinkingBusinessObjectId({
        id: businessObject.id,
        mode: next.mode,
        tool: next.tool,
        partType: next.partType,
      })
    );
  }

  function handleMainClick(e) {
    e.stopPropagation();
    if (isArmed) dispatch(setLinkingBusinessObjectId(null));
    else arm(tool);
  }

  function handleArrowClick(e) {
    e.stopPropagation();
    // anchored on the whole button, like the drawing tool picker
    setMenuAnchor(e.currentTarget.parentElement);
  }

  function handleSelect(next) {
    setMenuAnchor(null);
    arm(next);
  }

  // render

  return (
    <>
      <Box
        // is-on: armed, or its menu open — the row keeps its actions shown
        className={isOn ? "business-object-link-tool is-on" : undefined}
        sx={(theme) => ({
          display: "flex",
          alignItems: "center",
          borderRadius: 1,
          bgcolor: isOn
            ? "secondary.main"
            : alpha(theme.palette.secondary.main, 0.1),
          color: isOn ? "common.white" : "secondary.main",
        })}
      >
        <Tooltip title={isArmed ? exitS : `${tool.label} — ${tool.helper}`}>
          <IconButton
            size="small"
            onClick={handleMainClick}
            onPointerDown={stop}
            sx={{ p: 0.5, color: "inherit", borderRadius: 1 }}
          >
            <LinkToolIcon tool={tool} />
          </IconButton>
        </Tooltip>
        <Tooltip title={menuS}>
          <ButtonBase
            aria-label={menuS}
            onClick={handleArrowClick}
            onPointerDown={stop}
            sx={{
              alignSelf: "stretch",
              px: 0.125,
              color: "inherit",
              borderRadius: 1,
              opacity: 0.8,
              "&:hover": { opacity: 1 },
            }}
          >
            <KeyboardArrowDown sx={{ fontSize: 14 }} />
          </ButtonBase>
        </Tooltip>
      </Box>

      <Menu
        anchorEl={menuAnchor}
        open={Boolean(menuAnchor)}
        onClose={() => setMenuAnchor(null)}
        // portaled, but still a React child of the row: a click must not
        // bubble up to the row's onClick (selection of the object)
        onClick={stop}
        onPointerDown={stop}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        transformOrigin={{ vertical: "top", horizontal: "left" }}
        slotProps={{
          paper: {
            sx: {
              minWidth: 220,
              borderRadius: 2,
              border: "1px solid",
              borderColor: "panel.border",
              mt: 0.5,
            },
          },
        }}
      >
        {/* object name header */}
        <Box
          sx={{
            px: 2,
            py: 1,
            borderBottom: "1px solid",
            borderColor: "panel.border",
          }}
        >
          <Typography
            variant="body2"
            noWrap
            sx={{ fontWeight: 600, color: "panel.textPrimary", maxWidth: 260 }}
          >
            {businessObject.label}
          </Typography>
        </Box>

        {[false, true].flatMap((isExclusion) => [
          <ListSubheader
            key={`header-${isExclusion}`}
            disableSticky
            sx={{
              lineHeight: 2.2,
              fontSize: "0.68rem",
              fontWeight: 700,
              textTransform: "uppercase",
              color: "panel.textMuted",
              bgcolor: "transparent",
            }}
          >
            {isExclusion ? excludeS : includeS}
          </ListSubheader>,
          ...LINK_TOOLS.filter(
            (item) => Boolean(item.isExclusion) === isExclusion
          ).map((item) => (
            <MenuItem
              key={item.key}
              selected={item.key === tool.key}
              onClick={() => handleSelect(item)}
              sx={{ gap: 1, py: 0.75, fontSize: "0.8125rem" }}
            >
              <ListItemIcon sx={{ minWidth: 28 }}>
                <LinkToolIcon tool={item} fontSize={18} />
              </ListItemIcon>
              <ListItemText
                primary={item.label}
                secondary={item.helper}
                slotProps={{
                  primary: { variant: "body2" },
                  secondary: { variant: "caption" },
                }}
              />
            </MenuItem>
          )),
        ])}
      </Menu>
    </>
  );
}
