import { useDispatch, useSelector } from "react-redux";

import { setBaseMapsVectorMode } from "Features/viewers/viewersSlice";

import { Box, IconButton, Paper, Tooltip } from "@mui/material";

import { FLOATING_BUTTON_PADDING } from "Features/baseMapsGrid/components/ButtonBaseMapsGrid";

import { BASE_MAPS_VECTOR_MODE_OPTIONS } from "Features/baseMaps/constants/baseMapsVectorMode";

// How the vectors carried by base maps show (vector pack of a DXF / SVG /
// PDF import): hidden, translucent (50 %) or as imported. Applies to every
// 2D editor, to the base maps grid and to the 3D scene, over the vectors
// button and the layers menu of each base map. Same look as
// SelectorBaseMapsImageMode, next to it in the bottom bar
// (SectionBaseMapsBottomBarControls).
export default function SelectorBaseMapsVectorMode() {
  const dispatch = useDispatch();

  // data

  const vectorMode = useSelector((s) => s.viewers.baseMapsVectorMode);

  // render

  return (
    <Paper
      elevation={3}
      sx={{ borderRadius: "10px", display: "flex", overflow: "hidden" }}
    >
      {BASE_MAPS_VECTOR_MODE_OPTIONS.map(({ key, tooltip, Icon }) => {
        const selected = key === vectorMode;
        return (
          <Tooltip key={key} title={tooltip}>
            <Box
              sx={{
                display: "flex",
                ...(selected && {
                  bgcolor: "action.active",
                  color: "common.white",
                }),
              }}
            >
              <IconButton
                color={selected ? "inherit" : "default"}
                onClick={() => dispatch(setBaseMapsVectorMode(key))}
                sx={{ p: FLOATING_BUTTON_PADDING }}
              >
                <Icon />
              </IconButton>
            </Box>
          </Tooltip>
        );
      })}
    </Paper>
  );
}
