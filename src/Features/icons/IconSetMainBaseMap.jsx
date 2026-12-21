import SvgIcon from "@mui/material/SvgIcon";

// « Définir comme fond de plan principal » (ToolbarEditBaseMap): a pen
// writing on a losange standing for a base map seen in perspective — the
// main base map is the one the drawing tools write on.
const IconSetMainBaseMap = (props) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    {/* base map: a flat plan seen in perspective */}
    <polygon
      points="12,12.5 21,17 12,21.5 3,17"
      fill="currentColor"
      fillOpacity="0.3"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
    {/* pen: its tip on the plan, its body up to the right */}
    <polygon
      points="9,17 9.99,13.75 18.12,5.62 20.38,7.88 12.25,16.01"
      fill="currentColor"
      stroke="currentColor"
      strokeWidth="0.6"
      strokeLinejoin="round"
    />
    {/* pen cap, detached from the body */}
    <polygon
      points="19.1,4.64 20.2,3.54 22.46,5.8 21.36,6.9"
      fill="currentColor"
      stroke="currentColor"
      strokeWidth="0.6"
      strokeLinejoin="round"
    />
  </SvgIcon>
);

export default IconSetMainBaseMap;
