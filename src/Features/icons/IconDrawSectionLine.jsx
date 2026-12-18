import SvgIcon from "@mui/material/SvgIcon";

// « Dessiner un trait de coupe »: the section mark of IconSectionLine (line,
// end ticks, view-direction arrows), lowered to leave room for a small "+"
// (creation) in the top-right corner.
const IconDrawSectionLine = (props) => (
  <SvgIcon {...props} viewBox="0 0 20 20">
    {/* section line with end ticks */}
    <line
      x1="2"
      y1="11"
      x2="18"
      y2="11"
      stroke="currentColor"
      strokeWidth="1.5"
    />
    <line
      x1="2"
      y1="8"
      x2="2"
      y2="14"
      stroke="currentColor"
      strokeWidth="1.5"
    />
    <line
      x1="18"
      y1="9"
      x2="18"
      y2="14"
      stroke="currentColor"
      strokeWidth="1.5"
    />
    {/* view-direction arrows */}
    <path
      d="M5 19 L5 13 M3 15 L5 13 L7 15"
      stroke="currentColor"
      strokeWidth="1.5"
      fill="none"
    />
    <path
      d="M15 19 L15 13 M13 15 L15 13 L17 15"
      stroke="currentColor"
      strokeWidth="1.5"
      fill="none"
    />
    {/* "+" (top right) */}
    <path
      d="M15.5 1 L15.5 7.5 M12.25 4.25 L18.75 4.25"
      stroke="currentColor"
      strokeWidth="1.6"
      fill="none"
    />
  </SvgIcon>
);

export default IconDrawSectionLine;
