import SvgIcon from "@mui/material/SvgIcon";

// Offset zone ("zone décalée"): a zone of the base map (dashed outline)
// shifted off the image plane (solid outline).
const IconOffsetZone = (props) => (
  <SvgIcon {...props} viewBox="0 0 20 20">
    <rect
      x="2.5"
      y="6.5"
      width="10"
      height="10"
      stroke="currentColor"
      strokeWidth="1.2"
      strokeDasharray="2 2"
      fill="none"
    />
    <rect
      x="7.5"
      y="2.5"
      width="10"
      height="10"
      stroke="currentColor"
      strokeWidth="1.5"
      fill="none"
    />
    <path
      d="M4 15 L7 12 M4.5 12 L7 12 L7 14.5"
      stroke="currentColor"
      strokeWidth="1.2"
      fill="none"
    />
  </SvgIcon>
);

export default IconOffsetZone;
