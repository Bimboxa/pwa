import { useDispatch, useSelector } from "react-redux";

import {
  selectPopperHidden,
  setPopperHidden,
} from "Features/popperMapListings/popperMapListingsSlice";

import { IconButton, Tooltip } from "@mui/material";
import ListAlt from "@mui/icons-material/ListAlt";

// First button of the commands toolbar: toggles the templates popper of the
// editors (PopperMapListings). Off: the popper is not rendered — the helpers
// that replace it while a tool is armed (drawing helper...) still show. Not a
// command of the registry — same look as CommandButton in the toolbar row.
export default function ButtonToggleTemplatesPopper() {
  const dispatch = useDispatch();

  // strings

  const labelS = "Panneau d'annotations";

  // data

  const hidden = useSelector(selectPopperHidden);
  const shown = !hidden;

  // render

  return (
    <Tooltip title={labelS} enterDelay={400}>
      <IconButton
        size="small"
        onClick={() => dispatch(setPopperHidden(shown))}
        sx={{
          borderRadius: "8px",
          color: shown ? "secondary.contrastText" : "secondary.main",
          bgcolor: shown ? "secondary.main" : "transparent",
          "& .MuiSvgIcon-root": { fontSize: 18 },
          "&:hover": {
            color: shown ? "secondary.contrastText" : "secondary.dark",
            bgcolor: shown ? "secondary.dark" : "action.hover",
          },
        }}
      >
        <ListAlt />
      </IconButton>
    </Tooltip>
  );
}
