// Inline SVG thumbnail of the « Favoris » card of the base map creation
// section (same frame as baseMaps/components/IllustrationsCreateBaseMap).
export default function IllustrationFavoriteBaseMap() {
  return (
    <svg
      viewBox="0 0 172 110"
      width="100%"
      height="100%"
      preserveAspectRatio="xMidYMid slice"
      style={{ display: "block" }}
    >
      <rect
        x="42"
        y="18"
        width="88"
        height="74"
        fill="#fff"
        stroke="#d5d2da"
        strokeWidth="2"
      />
      <g stroke="#8b8794" fill="none" strokeWidth="3">
        <polyline points="54,78 54,34 96,34 96,56 118,56 118,78 54,78" />
      </g>
      <path
        d="M120 26c-3.2-5-11-3.2-11 3 0 5.2 6.4 9.2 11 13 4.6-3.8 11-7.800 11-13 0-6.200-7.800-8-11-3z"
        fill="#e05a6d"
      />
    </svg>
  );
}
