import SvgIcon from "@mui/material/SvgIcon";

// Face scope « annotation »: every face of the solid.
const IconFaceScopeAll = (props) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <path
      d="M12 3 L20 7.5 V16.5 L12 21 L4 16.5 V7.5 Z"
      fill="currentColor"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinejoin="round"
    />
    <path
      d="M4 7.5 L12 12 L20 7.5 M12 12 V21"
      fill="none"
      stroke="#fff"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
  </SvgIcon>
);

export default IconFaceScopeAll;
