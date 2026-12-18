import SvgIcon from "@mui/material/SvgIcon";

// Face scope « surface »: the whole face, across the edge that splits it.
const IconFaceScopeSurface = (props) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <rect
      x="4"
      y="5"
      width="16"
      height="14"
      fill="currentColor"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinejoin="round"
    />
    <line
      x1="4"
      y1="12"
      x2="20"
      y2="12"
      stroke="#fff"
      strokeWidth="1.4"
      strokeDasharray="2.5 2"
    />
  </SvgIcon>
);

export default IconFaceScopeSurface;
