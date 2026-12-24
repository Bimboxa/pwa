import { SvgIcon } from "@mui/material";
import { WidgetsOutlined } from "@mui/icons-material";
import { getShapeCategory } from "./drawingShapeConfig";

const DRAWING_SHAPES = [
  {
    key: "MARKER",
    label: "Repère",
    icon: (
      <SvgIcon fontSize="small" viewBox="0 0 20 20">
        <path
          d="M10 2C6.7 2 4 4.7 4 8c0 4.5 6 10 6 10s6-5.5 6-10c0-3.3-2.7-6-6-6zm0 8.5c-1.4 0-2.5-1.1-2.5-2.5S8.6 5.5 10 5.5s2.5 1.1 2.5 2.5S11.4 10.5 10 10.5z"
          fill="currentColor"
        />
      </SvgIcon>
    ),
  },
  {
    key: "POINT",
    label: "Point",
    icon: (
      <SvgIcon fontSize="small" viewBox="0 0 20 20">
        <circle cx="10" cy="10" r="7" fill="currentColor" />
      </SvgIcon>
    ),
  },
  {
    key: "LABEL",
    label: "Étiquette",
    icon: (
      <SvgIcon fontSize="small" viewBox="0 0 20 20">
        <rect
          x="2"
          y="5"
          width="16"
          height="10"
          rx="2"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        <text
          x="10"
          y="13"
          textAnchor="middle"
          fontSize="8"
          fill="currentColor"
        >
          Ab
        </text>
      </SvgIcon>
    ),
  },
  {
    key: "FREE_TEXT",
    label: "Texte",
    icon: (
      <SvgIcon fontSize="small" viewBox="0 0 20 20">
        <text
          x="10"
          y="14"
          textAnchor="middle"
          fontSize="14"
          fontWeight="bold"
          fill="currentColor"
        >
          T
        </text>
      </SvgIcon>
    ),
  },
  {
    key: "TABLE",
    label: "Tableau",
    icon: (
      <SvgIcon fontSize="small" viewBox="0 0 20 20">
        {/* grid: frame, header line, one row line, two column lines */}
        <rect
          x="2"
          y="4"
          width="16"
          height="12"
          rx="1"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        <path
          d="M2 8 H18 M2 12 H18 M7.5 4 V16 M12.5 4 V16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.2"
        />
      </SvgIcon>
    ),
  },
  {
    key: "DETAIL",
    label: "Détail",
    icon: (
      <SvgIcon fontSize="small" viewBox="0 0 20 20">
        <circle
          cx="8"
          cy="10"
          r="6"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        />
        <text
          x="8"
          y="13"
          textAnchor="middle"
          fontSize="8"
          fontWeight="bold"
          fill="currentColor"
        >
          A
        </text>
        <path d="M19 10 L14.2 7.8 L14.2 12.2 Z" fill="currentColor" />
      </SvgIcon>
    ),
  },
  {
    key: "IMAGE",
    label: "Image",
    icon: (
      <SvgIcon fontSize="small" viewBox="0 0 20 20">
        {/* picture frame with a sun and a hill */}
        <rect
          x="2"
          y="3"
          width="16"
          height="14"
          rx="2"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        <circle cx="7" cy="8" r="1.8" fill="currentColor" />
        <path d="M4 15 L9 10.5 L12 13 L14 11.5 L16 15 Z" fill="currentColor" />
      </SvgIcon>
    ),
  },
  {
    key: "POLYLINE",
    label: "Ligne",
    icon: (
      <SvgIcon fontSize="small" viewBox="0 0 20 20">
        <line
          x1="2"
          y1="10"
          x2="18"
          y2="10"
          stroke="currentColor"
          strokeWidth="4"
          strokeLinecap="round"
        />
      </SvgIcon>
    ),
  },
  {
    key: "POLYGON",
    label: "Surface",
    icon: (
      <SvgIcon fontSize="small" viewBox="0 0 20 20">
        <rect x="2" y="3" width="16" height="14" rx="2" fill="currentColor" />
      </SvgIcon>
    ),
  },
  {
    // Cut line of the Maillage module (Features/threedCutLines): a 3D-only
    // polyline whose ends are extended along the faces it lies on.
    key: "CUT_LINE",
    label: "Ligne de coupe",
    icon: (
      <SvgIcon fontSize="small" viewBox="0 0 20 20">
        <polyline
          points="2,16 9,16 9,5 18,5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="2" cy="16" r="2" fill="currentColor" />
        <circle cx="18" cy="5" r="2" fill="currentColor" />
      </SvgIcon>
    ),
  },
  {
    key: "DISC",
    label: "Disque",
    icon: (
      <SvgIcon fontSize="small" viewBox="0 0 20 20">
        <circle cx="10" cy="10" r="8" fill="currentColor" />
        <circle cx="10" cy="10" r="1.5" fill="#fff" />
      </SvgIcon>
    ),
  },
  {
    key: "RECTANGLE",
    label: "Rectangle",
    icon: (
      <SvgIcon fontSize="small" viewBox="0 0 20 20">
        <rect x="2" y="5" width="16" height="10" fill="currentColor" />
      </SvgIcon>
    ),
  },
  {
    key: "OPENING",
    label: "Ouverture",
    icon: (
      <SvgIcon fontSize="small" viewBox="0 0 20 20">
        <line
          x1="2"
          y1="10"
          x2="7"
          y2="10"
          stroke="currentColor"
          strokeWidth="4"
        />
        <line
          x1="13"
          y1="10"
          x2="18"
          y2="10"
          stroke="currentColor"
          strokeWidth="4"
        />
        <line
          x1="7"
          y1="6"
          x2="7"
          y2="14"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        <line
          x1="13"
          y1="6"
          x2="13"
          y2="14"
          stroke="currentColor"
          strokeWidth="1.5"
        />
      </SvgIcon>
    ),
  },
  {
    key: "CIRCULATION",
    label: "Circulation",
    icon: (
      <SvgIcon fontSize="small" viewBox="0 0 20 20">
        {/* path with a double-headed arrow */}
        <line
          x1="2"
          y1="10"
          x2="18"
          y2="10"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeOpacity="0.5"
        />
        <path d="M3 10 L8 6.5 L8 13.5 Z" fill="currentColor" />
        <path d="M17 10 L12 6.5 L12 13.5 Z" fill="currentColor" />
        <rect x="7" y="8.5" width="6" height="3" fill="currentColor" />
      </SvgIcon>
    ),
  },
  {
    key: "COTE",
    label: "Cote",
    icon: (
      <SvgIcon fontSize="small" viewBox="0 0 20 20">
        <line
          x1="3"
          y1="6"
          x2="3"
          y2="12"
          stroke="currentColor"
          strokeWidth="1"
          strokeDasharray="2 2"
        />
        <line
          x1="17"
          y1="6"
          x2="17"
          y2="12"
          stroke="currentColor"
          strokeWidth="1"
          strokeDasharray="2 2"
        />
        <line
          x1="3"
          y1="9"
          x2="17"
          y2="9"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <text x="10" y="7" textAnchor="middle" fontSize="6" fill="currentColor">
          12
        </text>
      </SvgIcon>
    ),
  },
  {
    key: "RULER",
    label: "Règle",
    icon: (
      <SvgIcon fontSize="small" viewBox="0 0 20 20">
        {/* measured polyline */}
        <line
          x1="5"
          y1="2"
          x2="5"
          y2="18"
          stroke="currentColor"
          strokeWidth="1"
          strokeDasharray="2 2"
        />
        {/* alignment line + graduation ticks */}
        <line
          x1="13"
          y1="2"
          x2="13"
          y2="18"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        {[2, 8, 12, 18].map((y) => (
          <line
            key={y}
            x1={y === 2 || y === 18 ? 10 : 11}
            y1={y}
            x2={y === 2 || y === 18 ? 16 : 15}
            y2={y}
            stroke="currentColor"
            strokeWidth="1.5"
          />
        ))}
      </SvgIcon>
    ),
  },
  {
    key: "LINEAR_LAYOUT",
    label: "Calepinage linéaire",
    icon: (
      <SvgIcon fontSize="small" viewBox="0 0 20 20">
        {/* axis with arrowheads */}
        <line
          x1="2"
          y1="10"
          x2="18"
          y2="10"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        <path d="M2 10 L5 8.5 L5 11.5 Z" fill="currentColor" />
        <path d="M18 10 L15 8.5 L15 11.5 Z" fill="currentColor" />
        {/* bar ticks */}
        {[7, 10, 13].map((x) => (
          <line
            key={x}
            x1={x}
            y1="6.5"
            x2={x}
            y2="13.5"
            stroke="currentColor"
            strokeWidth="1.5"
          />
        ))}
      </SvgIcon>
    ),
  },
  // Legacy template shape: section marks are now template-less helpers of
  // the Fonds de plan module (command « Dessiner un trait de coupe »,
  // Features/baseMapLinks). The entry only keeps the existing templates of
  // that shape readable — the shape picker hides it (legacyOnly).
  {
    key: "BASE_MAP_LINK",
    label: "Coupe - Elévation",
    legacyOnly: true,
    icon: (
      <SvgIcon fontSize="small" viewBox="0 0 20 20">
        {/* section line with end ticks */}
        <line
          x1="2"
          y1="8"
          x2="18"
          y2="8"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        <line
          x1="2"
          y1="5"
          x2="2"
          y2="11"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        <line
          x1="18"
          y1="5"
          x2="18"
          y2="11"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        {/* view-direction arrows (observer below the line) */}
        <path
          d="M5 16 L5 10 M3 12 L5 10 L7 12"
          stroke="currentColor"
          strokeWidth="1.5"
          fill="none"
        />
        <path
          d="M15 16 L15 10 M13 12 L15 10 L17 12"
          stroke="currentColor"
          strokeWidth="1.5"
          fill="none"
        />
      </SvgIcon>
    ),
  },
  // No REVOLUTION_AXIS entry: revolution axes are not template shapes, they
  // are drawn from the "Axe de révolution" drawing tool (base map + scope).
  {
    key: "OBJECT_3D",
    label: "Objet 3D",
    icon: (
      <SvgIcon fontSize="small" viewBox="0 0 20 20">
        <path
          d="M10 2 L17 6 L17 14 L10 18 L3 14 L3 6 Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path
          d="M3 6 L10 10 L17 6 M10 10 L10 18"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      </SvgIcon>
    ),
  },
  // BLOCK (Features/blocks): a pointer to a block; drawing = placing its
  // instances.
  {
    key: "BLOCK",
    label: "Bloc",
    icon: <WidgetsOutlined fontSize="small" />,
  },
  // SYSTEM (Features/systems): a pointer to a system listing.
  {
    key: "SYSTEM",
    label: "Système",
    icon: (
      <SvgIcon fontSize="small" viewBox="0 0 20 20">
        <rect
          x="2.5"
          y="2.5"
          width="6"
          height="6"
          rx="1"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        <rect
          x="11.5"
          y="11.5"
          width="6"
          height="6"
          rx="1"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        <path
          d="M8.5 5.5 H14.5 V11.5 M5.5 8.5 V14.5 H11.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
        />
      </SvgIcon>
    ),
  },
  // COMPONENT (Features/annotationComponents): one drawn line, several
  // annotations — a line carrying the « c » badge.
  {
    key: "COMPONENT",
    label: "Composant",
    icon: (
      <SvgIcon fontSize="small" viewBox="0 0 20 20">
        <line
          x1="2"
          y1="8"
          x2="18"
          y2="8"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <circle cx="14" cy="14" r="5" fill="currentColor" />
        <text
          x="14"
          y="16.6"
          textAnchor="middle"
          fontSize="7.5"
          fontWeight="bold"
          fill="#fff"
          fontFamily="sans-serif"
        >
          c
        </text>
      </SvgIcon>
    ),
  },
];

export function resolveShapeCategory(shape) {
  // Delegate to config for known shapes, handle legacy values
  const category = getShapeCategory(shape);
  if (category) return category;

  // Legacy fallbacks
  if (shape === "POLYLINE_2D" || shape === "STRIP") return "polyline";
  if (shape === "SURFACE_2D" || shape === "RECTANGLE") return "rectangle";
  if (shape === "POINT_2D") return "circle";

  return "circle";
}

export default DRAWING_SHAPES;
