import SvgIcon from "@mui/material/SvgIcon";

// Level plane ("plan de niveau"): a sheet seen in perspective with its
// height arrow.
const IconLevelPlane = (props) => (
  <SvgIcon {...props} viewBox="0 0 20 20">
    <path
      d="M2.5 9.5 L8 6.5 L17.5 9.5 L12 12.5 Z"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinejoin="round"
      fill="currentColor"
      fillOpacity="0.25"
    />
    <path
      d="M5 17.5 L5 12.5 M3.5 14 L5 12.5 L6.5 14 M3.5 17.5 L6.5 17.5"
      stroke="currentColor"
      strokeWidth="1.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    />
  </SvgIcon>
);

export default IconLevelPlane;
