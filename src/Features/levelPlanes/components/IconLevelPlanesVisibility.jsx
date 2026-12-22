import SvgIcon from "@mui/material/SvgIcon";

// « Afficher les plans de niveau »: the layers glyph of the level planes
// manager (MUI LayersOutlined), slightly reduced, with a small eye in the
// top right corner.
const IconLevelPlanesVisibility = (props) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <path
      transform="translate(0 3.6) scale(0.85)"
      d="m11.99 18.54-7.37-5.73L3 14.07l9 7 9-7-1.63-1.27zM12 16l7.36-5.73L21 9l-9-7-9 7 1.63 1.27zm0-11.47L17.74 9 12 13.47 6.26 9z"
    />
    <path
      d="M15.2 4.6 Q19 0.4 22.8 4.6 Q19 8.8 15.2 4.6 Z"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinejoin="round"
      fill="none"
    />
    <circle cx="19" cy="4.6" r="1.2" />
  </SvgIcon>
);

export default IconLevelPlanesVisibility;
