import SvgIcon from "@mui/material/SvgIcon";

// « Dessiner un réseau de points d'ancrage »: the chain of IconAnchorNetwork,
// shrunk towards the bottom-left to leave room for a small "+" (creation) in
// the top-right corner.
const IconDrawAnchorNetwork = (props) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <path
      d="M3.5 20 L9 10.5 L17 16"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeDasharray="2.5 2"
      fill="none"
    />
    <circle cx="3.5" cy="20" r="2.4" fill="currentColor" />
    <circle cx="9" cy="10.5" r="2.4" fill="currentColor" />
    <circle cx="17" cy="16" r="2.4" fill="currentColor" />
    {/* plus */}
    <path
      d="M19 1.5 L19 8.5 M15.5 5 L22.5 5"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      fill="none"
    />
  </SvgIcon>
);

export default IconDrawAnchorNetwork;
