import { Typography } from "@mui/material";

// ---------------------------------------------------------------------------
// HotkeyCap — small outlined key cap naming the hotkey of a command inside a
// button or a row ("N" next to « Nouveau gabarit »). Same recipe as the
// "Ctrl + S" of the top bar save button: it inherits the colour of its host.
// ---------------------------------------------------------------------------

export default function HotkeyCap({ children, sx }) {
  return (
    <Typography
      component="span"
      variant="caption"
      sx={{
        ml: 1,
        fontSize: "0.6rem",
        lineHeight: 1,
        px: 0.5,
        py: 0.25,
        border: "1px solid currentColor",
        borderRadius: 0.5,
        opacity: 0.7,
        whiteSpace: "nowrap",
        flexShrink: 0,
        ...sx,
      }}
    >
      {children}
    </Typography>
  );
}
