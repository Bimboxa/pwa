import SvgIcon from "@mui/material/SvgIcon";

// « Couper » (CUT_BY_ANNOTATION, 3D): a cube crossed by a slanted cutting
// plane that overshoots it on every side, with a pair of scissors in the
// corner — the selected annotation cuts what it intercepts.
const IconCutByAnnotation = (props) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    {/* cube: front face, top face, right face */}
    <g
      fill="currentColor"
      fillOpacity="0.2"
      stroke="currentColor"
      strokeWidth="1.2"
      strokeLinejoin="round"
    >
      <polygon points="4,9 13,9 13,20 4,20" />
      <polygon points="4,9 8,5.5 17,5.5 13,9" />
      <polygon points="13,9 17,5.5 17,16.5 13,20" />
    </g>
    {/* cutting plane */}
    <polygon
      points="1,16 13.5,16 21,10.5 8.5,10.5"
      fill="currentColor"
      fillOpacity="0.5"
      stroke="currentColor"
      strokeWidth="1.2"
      strokeLinejoin="round"
    />
    {/* scissors */}
    <g
      fill="none"
      stroke="currentColor"
      strokeWidth="1.2"
      strokeLinecap="round"
    >
      <circle cx="18.6" cy="19.2" r="1.5" />
      <circle cx="21.6" cy="16.2" r="1.5" />
      <line x1="17.6" y1="18" x2="15" y2="13" />
      <line x1="20.4" y1="15.2" x2="15.4" y2="12.6" />
    </g>
  </SvgIcon>
);

export default IconCutByAnnotation;
