import SvgIcon from "@mui/material/SvgIcon";

// « Dessiner un plan de niveau »: the layers glyph of the level planes
// manager (MUI LayersOutlined), slightly reduced, with a small plus in the
// top right corner.
const IconLevelPlaneAdd = (props) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <path
      transform="translate(0 3.6) scale(0.85)"
      d="m11.99 18.54-7.37-5.73L3 14.07l9 7 9-7-1.63-1.27zM12 16l7.36-5.73L21 9l-9-7-9 7 1.63 1.27zm0-11.47L17.74 9 12 13.47 6.26 9z"
    />
    <path
      d="M19.5 2 V7 M17 4.5 H22"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      fill="none"
    />
  </SvgIcon>
);

export default IconLevelPlaneAdd;
