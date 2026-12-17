import { createSvgIcon } from "@mui/material/utils";

// Icon of « Ligne auto »: a polyline with its vertices under two sparkles —
// lines detected automatically. Drawn on the 24 × 24 grid of the MUI icons,
// in the current colour.
const IconAutoLine = createSvgIcon(
  <>
    <path
      d="M3 20.5 9 14l5 4.5L21 11"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="3" cy="20.5" r="1.9" />
    <circle cx="9" cy="14" r="1.9" />
    <circle cx="14" cy="18.5" r="1.9" />
    <circle cx="21" cy="11" r="1.9" />
    <path d="M7 1.5 8.1 4.4 11 5.5 8.1 6.6 7 9.5 5.9 6.6 3 5.5 5.9 4.4z" />
    <path d="M15.5 2l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z" />
  </>,
  "AutoLine"
);

export default IconAutoLine;
