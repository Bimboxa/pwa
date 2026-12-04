import SvgIcon from "@mui/material/SvgIcon";

// « Altitude d'un point du fond de plan » (SET_BASE_MAP_POINT_HEIGHT): a
// base map seen in perspective, a point picked on it and the vertical
// double arrow of its altitude.
const IconBaseMapPointHeight = (props) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    {/* base map: a flat plan seen in perspective */}
    <polygon
      points="12,13.5 21,17.5 12,21.5 3,17.5"
      fill="currentColor"
      fillOpacity="0.3"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
    {/* picked point */}
    <circle cx="12" cy="17.5" r="1.6" fill="currentColor" />
    {/* altitude: vertical double arrow */}
    <line
      x1="12"
      y1="3"
      x2="12"
      y2="13"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
    <polyline
      points="9.2,5.6 12,2.8 14.8,5.6"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <polyline
      points="9.2,10.4 12,13.2 14.8,10.4"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </SvgIcon>
);

export default IconBaseMapPointHeight;
