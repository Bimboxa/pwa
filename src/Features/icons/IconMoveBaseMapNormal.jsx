import SvgIcon from "@mui/material/SvgIcon";

// « Translater le fond de plan selon sa normale » (MOVE_BASE_MAP_NORMAL, 3D):
// a vertical plane seen in perspective and a translation arrow leaving it
// along its normal.
const IconMoveBaseMapNormal = (props) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    {/* base map: a vertical plan seen in perspective */}
    <polygon
      points="3,3.5 10.5,7 10.5,21 3,17.5"
      fill="currentColor"
      fillOpacity="0.3"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
    {/* grabbed point on the plane */}
    <circle cx="6.75" cy="12.25" r="1.3" fill="currentColor" />
    {/* translation arrow along the normal */}
    <line
      x1="6.75"
      y1="12.25"
      x2="21"
      y2="12.25"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
    <polyline
      points="17.5,8.75 21,12.25 17.5,15.75"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </SvgIcon>
);

export default IconMoveBaseMapNormal;
