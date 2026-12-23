import SvgIcon from "@mui/material/SvgIcon";

// « Annotations du réseau »: an annotation (solid quad) hooked on two anchor
// points of a dashed chain.
const IconAnchorNetworkAnnotations = (props) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <path
      d="M5 8 L19 8 L19 20 L5 20 Z"
      stroke="currentColor"
      strokeWidth="1.4"
      fill="currentColor"
      fillOpacity="0.18"
    />
    <path
      d="M1.5 3 L5 8 L19 8 L22.5 3"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeDasharray="2.5 2"
      fill="none"
    />
    <circle cx="5" cy="8" r="2.6" fill="currentColor" />
    <circle cx="19" cy="8" r="2.6" fill="currentColor" />
  </SvgIcon>
);

export default IconAnchorNetworkAnnotations;
