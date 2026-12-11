import SvgIcon from "@mui/material/SvgIcon";

// « Révolution » (REVOLVE): a profile revolved around a vertical axis — the
// dash-dotted axis, the profile as a thick stroke on its right, its mirrored
// ghost on the left and the two ellipses of the swept surface.
const IconRevolve = (props) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    {/* swept surface */}
    <path
      d="M17,6 L19,18 A7,2.2 0 0 1 5,18 L7,6 A5,1.8 0 0 1 17,6 Z"
      fill="currentColor"
      fillOpacity="0.2"
      stroke="none"
    />
    {/* rims */}
    <ellipse
      cx="12"
      cy="6"
      rx="5"
      ry="1.8"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.2"
    />
    <path
      d="M5,18 A7,2.2 0 0 0 19,18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.2"
    />
    {/* ghost profile */}
    <line
      x1="7"
      y1="6"
      x2="5"
      y2="18"
      stroke="currentColor"
      strokeWidth="1.2"
      strokeDasharray="2 1.5"
    />
    {/* profile */}
    <line
      x1="17"
      y1="6"
      x2="19"
      y2="18"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
    />
    {/* axis */}
    <line
      x1="12"
      y1="2"
      x2="12"
      y2="22"
      stroke="currentColor"
      strokeWidth="1.2"
      strokeDasharray="4 1.5 1 1.5"
    />
  </SvgIcon>
);

export default IconRevolve;
