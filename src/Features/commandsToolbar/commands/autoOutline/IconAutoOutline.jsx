import { createSvgIcon } from "@mui/material/utils";

// Icon of « Contour auto »: the thick outer contour of an L-shaped building
// under two sparkles — outer walls detected automatically. Drawn on the
// 24 × 24 grid of the MUI icons, in the current colour.
const IconAutoOutline = createSvgIcon(
  <>
    <path
      d="M4 11.5h9v4.5h7v5.5H4z"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinejoin="miter"
    />
    <path d="M7 1 8.1 3.9 11 5 8.1 6.1 7 9 5.9 6.1 3 5 5.9 3.9z" />
    <path d="M15.5 4l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z" />
  </>,
  "AutoOutline"
);

export default IconAutoOutline;
