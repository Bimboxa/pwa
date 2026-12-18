import SvgIcon from "@mui/material/SvgIcon";

// « Ouverture rectangulaire » (RECT_OPENING, 3D): a wall seen from the front
// with a rectangular hole carved through it.
const IconRectOpening = (props) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    {/* wall with its hole (even-odd) */}
    <path
      d="M3 4h18v16H3z M8 8v8h8V8z"
      fill="currentColor"
      fillOpacity="0.25"
      fillRule="evenodd"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinejoin="round"
    />
    {/* depth of the hole */}
    <path
      d="M8 8l2.2 1.8M10.2 9.8V16M10.2 9.8H16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </SvgIcon>
);

export default IconRectOpening;
