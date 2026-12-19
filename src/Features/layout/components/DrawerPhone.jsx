import { Box, Drawer, IconButton, Typography } from "@mui/material";
import { Close } from "@mui/icons-material";

import useIsLandscape from "../hooks/useIsLandscape";

// Panel of the phone layout, sliding over the editor: a bottom sheet in
// portrait, a side panel on the right in landscape (the height is too short
// for a sheet there).
export default function DrawerPhone({ open, onClose, title, children }) {
  // data

  const isLandscape = useIsLandscape();

  // render

  return (
    <Drawer
      open={open}
      onClose={onClose}
      anchor={isLandscape ? "right" : "bottom"}
      slotProps={{
        paper: {
          sx: {
            display: "flex",
            flexDirection: "column",
            ...(isLandscape
              ? {
                  width: "min(420px, 62vw)",
                  height: 1,
                  pr: "env(safe-area-inset-right)",
                }
              : {
                  width: 1,
                  height: "82%",
                  borderRadius: "20px 20px 0 0",
                  pb: "env(safe-area-inset-bottom)",
                }),
          },
        },
      }}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          pl: 2,
          pr: 1,
          minHeight: 52,
          flexShrink: 0,
          borderBottom: "1px solid",
          borderColor: "divider",
        }}
      >
        <Typography sx={{ flex: 1, minWidth: 0, fontWeight: 600 }} noWrap>
          {title}
        </Typography>
        <IconButton
          onClick={onClose}
          aria-label="Fermer"
          sx={{ width: 44, height: 44 }}
        >
          <Close />
        </IconButton>
      </Box>
      <Box
        sx={{
          flex: 1,
          minHeight: 0,
          overflowY: "auto",
          display: "flex",
          flexDirection: "column",
        }}
      >
        {children}
      </Box>
    </Drawer>
  );
}
