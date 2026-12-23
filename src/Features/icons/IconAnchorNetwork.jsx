import SvgIcon from "@mui/material/SvgIcon";

// « Réseaux de points d'ancrage »: a dashed chain through three anchor
// points (filled dots).
const IconAnchorNetwork = (props) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <path
      d="M4 18 L11 7 L20 13"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeDasharray="2.5 2"
      fill="none"
    />
    <circle cx="4" cy="18" r="2.6" fill="currentColor" />
    <circle cx="11" cy="7" r="2.6" fill="currentColor" />
    <circle cx="20" cy="13" r="2.6" fill="currentColor" />
  </SvgIcon>
);

export default IconAnchorNetwork;
