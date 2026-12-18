import SvgIcon from "@mui/material/SvgIcon";

// « Localiser un trait de coupe »: the section mark of IconSectionLine (line,
// end ticks, view-direction arrows), lowered to leave room for a small
// "locate" target in the top-right corner.
const IconLocateSectionLine = (props) => (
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
    {/* locate target (top right) */}
    <circle
      cx="15.5"
      cy="4.5"
      r="2.5"
      stroke="currentColor"
      strokeWidth="1.1"
      fill="none"
    />
    <circle cx="15.5" cy="4.5" r="0.9" fill="currentColor" />
    <path
      d="M15.5 0.5 L15.5 2 M15.5 7 L15.5 8.5 M11.5 4.5 L13 4.5 M18 4.5 L19.5 4.5"
      stroke="currentColor"
      strokeWidth="1.1"
      fill="none"
    />
  </SvgIcon>
);

export default IconLocateSectionLine;
