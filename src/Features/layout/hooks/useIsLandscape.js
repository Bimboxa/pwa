import { useMediaQuery } from "@mui/material";

// Orientation of the viewport (used by the phone layout: the bars move to the
// sides in landscape, to keep the height for the content).
export default function useIsLandscape() {
  return useMediaQuery("(orientation: landscape)", { noSsr: true });
}
