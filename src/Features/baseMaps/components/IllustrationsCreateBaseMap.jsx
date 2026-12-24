// Inline SVG thumbnails for the create-baseMap option cards.

const GRID = "#e9e7ee";
const LIGHT = "#d5d2da";
const STROKE = "#8b8794";

function SvgFrame({ children, bgcolor }) {
  return (
    <svg
      viewBox="0 0 172 110"
      width="100%"
      height="100%"
      preserveAspectRatio="xMidYMid slice"
      style={{ display: "block", background: bgcolor ?? "transparent" }}
    >
      {children}
    </svg>
  );
}

function GridLines({ step = 20, color = GRID }) {
  const vLines = [];
  const hLines = [];
  for (let x = step; x < 172; x += step) {
    vLines.push(<line key={`v${x}`} x1={x} y1={0} x2={x} y2={110} />);
  }
  for (let y = step; y < 110; y += step) {
    hLines.push(<line key={`h${y}`} x1={0} y1={y} x2={172} y2={y} />);
  }
  return (
    <g stroke={color} strokeWidth="1">
      {vLines}
      {hLines}
    </g>
  );
}

export function IllustrationDwg() {
  return (
    <SvgFrame>
      <GridLines />
      <g stroke={STROKE} fill="none">
        <rect x="36" y="22" width="100" height="66" strokeWidth="4" />
        <line x1="88" y1="22" x2="88" y2="52" strokeWidth="3" />
        <line x1="36" y1="52" x2="70" y2="52" strokeWidth="3" />
        <line x1="102" y1="52" x2="136" y2="52" strokeWidth="3" />
        <line x1="60" y1="52" x2="60" y2="88" strokeWidth="3" />
      </g>
    </SvgFrame>
  );
}

export function IllustrationPdf() {
  return (
    <SvgFrame>
      <rect
        x="56"
        y="12"
        width="60"
        height="86"
        fill="#fff"
        stroke={LIGHT}
        strokeWidth="2"
      />
      <g stroke={LIGHT} strokeWidth="3" strokeLinecap="round">
        <line x1="64" y1="26" x2="102" y2="26" />
        <line x1="64" y1="34" x2="94" y2="34" />
        <line x1="64" y1="42" x2="100" y2="42" />
      </g>
      <rect
        x="64"
        y="52"
        width="34"
        height="34"
        fill="none"
        stroke={STROKE}
        strokeWidth="2"
      />
    </SvgFrame>
  );
}

export function IllustrationImage() {
  return (
    <SvgFrame bgcolor="#f4f1f5">
      <g stroke="#e2dde6" strokeWidth="10">
        <line x1="-20" y1="110" x2="90" y2="-20" />
        <line x1="20" y1="130" x2="130" y2="0" />
        <line x1="60" y1="150" x2="170" y2="20" />
        <line x1="100" y1="170" x2="210" y2="40" />
      </g>
      <circle cx="86" cy="55" r="12" fill={LIGHT} />
    </SvgFrame>
  );
}

// Photo of a surface seen in perspective, with the rectification quad
export function IllustrationPhoto() {
  return (
    <SvgFrame bgcolor="#f4f1f5">
      <path d="M 0 110 L 52 26 H 120 L 172 110 Z" fill="#e9e5ec" />
      <g stroke="#fff" strokeWidth="2">
        <line x1="69" y1="26" x2="43" y2="110" />
        <line x1="86" y1="26" x2="86" y2="110" />
        <line x1="103" y1="26" x2="129" y2="110" />
        <line x1="42" y1="42" x2="130" y2="42" />
        <line x1="29" y1="63" x2="143" y2="63" />
        <line x1="12" y1="90" x2="160" y2="90" />
      </g>
      <path
        d="M 64 42 H 108 L 124 90 H 48 Z"
        fill="none"
        stroke={STROKE}
        strokeWidth="2"
        strokeDasharray="5 4"
      />
      <g fill="#fff" stroke={STROKE} strokeWidth="2">
        <circle cx="64" cy="42" r="4" />
        <circle cx="108" cy="42" r="4" />
        <circle cx="124" cy="90" r="4" />
        <circle cx="48" cy="90" r="4" />
      </g>
    </SvgFrame>
  );
}

export function IllustrationCamera() {
  return (
    <SvgFrame bgcolor="#f4f1f5">
      <g stroke={STROKE} strokeWidth="3" strokeLinejoin="round" fill="#fff">
        <path d="M 50 40 H 70 L 76 30 H 96 L 102 40 H 122 V 84 H 50 Z" />
        <circle cx="86" cy="61" r="13" />
      </g>
      <circle cx="86" cy="61" r="5" fill={LIGHT} />
      <circle cx="112" cy="49" r="2.5" fill={STROKE} />
    </SvgFrame>
  );
}

export function IllustrationImportFile() {
  return (
    <SvgFrame>
      <rect
        x="40"
        y="18"
        width="92"
        height="74"
        rx="8"
        fill="none"
        stroke={LIGHT}
        strokeWidth="2"
        strokeDasharray="6 5"
      />
      <g
        stroke={STROKE}
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      >
        <line x1="86" y1="72" x2="86" y2="40" />
        <polyline points="73,52 86,39 99,52" />
      </g>
    </SvgFrame>
  );
}

export function IllustrationBlankPage() {
  return (
    <SvgFrame>
      <GridLines step={14} />
    </SvgFrame>
  );
}

// « Plan de repérage »: a sheet carrying its own drawing (surface, line,
// numbered discs) and its table.
export function IllustrationReperagePlan() {
  return (
    <SvgFrame>
      <GridLines step={14} />
      <rect x="22" y="52" width="74" height="26" fill={LIGHT} stroke={STROKE} />
      <rect x="22" y="30" width="22" height="22" fill={LIGHT} stroke={STROKE} />
      <path
        d="M 44 44 H 96"
        fill="none"
        stroke="#f4a72b"
        strokeWidth="4"
        strokeDasharray="6 3"
      />
      <g fill="#ffffff" stroke={STROKE}>
        <circle cx="58" cy="22" r="6" />
        <circle cx="76" cy="22" r="6" />
      </g>
      <path d="M 58 28 L 62 44 M 76 28 L 80 62" stroke={STROKE} fill="none" />
      <g fill="#ffffff" stroke={STROKE}>
        <rect x="112" y="30" width="44" height="48" />
        <path d="M 112 42 H 156 M 112 54 H 156 M 112 66 H 156 M 124 30 V 78" />
      </g>
    </SvgFrame>
  );
}

export function IllustrationOrthophoto() {
  return (
    <SvgFrame bgcolor="#d9d4cf">
      {/* overlapping top-down photos assembled into one mosaic */}
      <g stroke="#f4f2ee" strokeWidth="2">
        <rect x="22" y="18" width="62" height="44" fill="#a59a92" />
        <rect
          x="70"
          y="30"
          width="62"
          height="44"
          fill="#8f857e"
          transform="rotate(6 101 52)"
        />
        <rect
          x="44"
          y="56"
          width="62"
          height="40"
          fill="#b3a9a1"
          transform="rotate(-4 75 76)"
        />
      </g>
      {/* camera stations */}
      <g fill="#ffffff" stroke="#0d47a1" strokeWidth="1.5">
        <rect x="42" y="32" width="20" height="11" rx="2" />
        <rect x="92" y="44" width="20" height="11" rx="2" />
        <rect x="64" y="72" width="20" height="11" rx="2" />
      </g>
    </SvgFrame>
  );
}

export function IllustrationReconstruction3d() {
  return (
    <SvgFrame bgcolor="#d9d4cf">
      {/* reconstructed volume */}
      <g stroke="#f4f2ee" strokeWidth="1.5" strokeLinejoin="round">
        <polygon points="58,62 96,50 134,62 96,76" fill="#b3a9a1" />
        <polygon points="58,62 96,76 96,98 58,84" fill="#8f857e" />
        <polygon points="134,62 96,76 96,98 134,84" fill="#a59a92" />
      </g>
      {/* camera path around it */}
      <path
        d="M 22 78 C 30 30, 86 12, 150 34"
        fill="none"
        stroke="#0d47a1"
        strokeWidth="1.5"
        strokeDasharray="4 3"
      />
      <g fill="#ffffff" stroke="#0d47a1" strokeWidth="1.5">
        <circle cx="22" cy="78" r="4" />
        <circle cx="46" cy="40" r="4" />
        <circle cx="96" cy="23" r="4" />
        <circle cx="150" cy="34" r="4" />
      </g>
    </SvgFrame>
  );
}

export function IllustrationSatellite() {
  return (
    <SvgFrame bgcolor="#ccd8c3">
      <rect x="0" y="48" width="172" height="14" fill="#b9c7ae" />
      <rect x="34" y="24" width="20" height="12" fill="#f4f2ee" />
      <rect x="112" y="72" width="24" height="14" fill="#f4f2ee" />
      <line x1="0" y1="20" x2="172" y2="34" stroke="#b9c7ae" strokeWidth="4" />
    </SvgFrame>
  );
}

export function IllustrationScene3d() {
  return (
    <SvgFrame bgcolor="#d9d4cf">
      {/* textured mesh seen from above: a roof + ground facets */}
      <g stroke="#8b8794" strokeWidth="1" fill="#e8e2dc">
        <polygon points="20,90 60,70 100,88 62,104" />
        <polygon points="60,70 100,52 140,70 100,88" />
        <polygon points="100,88 140,70 160,84 118,100" />
      </g>
      <g stroke="#6f6a78" strokeWidth="1.5">
        <polygon points="52,40 94,22 124,40 84,58" fill="#b8aea5" />
        <polygon points="52,40 84,58 84,76 52,58" fill="#9c918a" />
        <polygon points="84,58 124,40 124,58 84,76" fill="#aca29a" />
      </g>
      <rect
        x="36"
        y="14"
        width="104"
        height="74"
        fill="none"
        stroke="#3a3542"
        strokeWidth="2"
        strokeDasharray="6 4"
      />
    </SvgFrame>
  );
}
