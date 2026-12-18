import SvgIcon from "@mui/material/SvgIcon";

// Outline of a bounding box around an object (dashed circle).
const IconBboxOutline = (props) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <rect
      x="4"
      y="4"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
    <circle
      cx="12"
      cy="12"
      r="6"
      fill="currentColor"
      opacity="0.3"
      stroke="none"
    />
    <rect x="2.5" y="2.5" width="3" height="3" fill="currentColor" />
    <rect x="18.5" y="2.5" width="3" height="3" fill="currentColor" />
    <rect x="2.5" y="18.5" width="3" height="3" fill="currentColor" />
    <rect x="18.5" y="18.5" width="3" height="3" fill="currentColor" />
  </SvgIcon>
);

export default IconBboxOutline;
