import SvgIcon from "@mui/material/SvgIcon";

// Edge scope « annotation »: every edge — the contour and the loop inside.
const IconEdgeScopeAll = (props) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <rect
      x="3"
      y="4"
      width="18"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinejoin="round"
    />
    <rect
      x="8"
      y="9"
      width="8"
      height="6"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinejoin="round"
    />
  </SvgIcon>
);

export default IconEdgeScopeAll;
