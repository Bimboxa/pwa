import SvgIcon from "@mui/material/SvgIcon";

// « Localiser le personnage »: the character of the « Personnage » command
// (same glyph as its toolbar icon, a little smaller) with a small map pin in
// the top-right corner — the scale figure is brought to a place.
const IconLocateScaleFigure = (props) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <g transform="translate(-0.5 4.3) scale(0.82)">
      <path
        fill="currentColor"
        d="M20.5 6c-2.61.7-5.67 1-8.5 1s-5.89-.3-8.5-1L3 8c1.86.5 4 .83 6 1v13h2v-6h2v6h2V9c2-.17 4.14-.5 6-1zM12 6c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2"
      />
    </g>
    <path
      fill="currentColor"
      fillRule="evenodd"
      d="M19.6 0.8a3.3 3.3 0 0 0-3.3 3.3c0 2.4 3.3 5.5 3.3 5.5s3.3-3.1 3.3-5.5A3.3 3.3 0 0 0 19.6 0.8zm0 4.5a1.2 1.2 0 1 1 0-2.4 1.2 1.2 0 0 1 0 2.4z"
    />
  </SvgIcon>
);

export default IconLocateScaleFigure;
