import { useEffect, useState, useSyncExternalStore } from "react";

import { useSelector } from "react-redux";

import { Box } from "@mui/material";

import useAnnotationTemplates from "Features/annotations/hooks/useAnnotationTemplates";
import { EDGE_SCOPE_MODES } from "Features/meshPaint/constants/edgeScopeModes";
import { FACE_SCOPE_MODES } from "Features/meshPaint/constants/faceScopeModes";
import { MESH_PAINT_PART_TYPES } from "Features/meshPaint/constants/meshPaintConstants";
import {
  getMeshBrushOverlayState,
  subscribeMeshBrushOverlay,
} from "Features/meshPaint/js/meshBrushOverlayStore";
import {
  selectIsMeshBrushTemplateless,
  selectMeshBrushPartType,
  selectMeshBrushTemplateId,
} from "Features/meshPaint/utils/meshBrushSelectors";
import { isWalkBrushDrawingMode } from "Features/meshPaint/utils/meshBrushTools";
import getMeshPaintColor from "Features/meshPaint/utils/getMeshPaintColor";

import {
  PAINT_WALK_TOOL,
  WALK_TOOLS,
  getShootState,
  subscribeShoot,
} from "../services/shootAimStore";
import { JET_MODES } from "../services/shootSprayController";

// Base placement of the weapon image: centered, pushed right by 3/4 of its
// width, and tilted back (top away from the viewer) so the gun reads as
// aimed at the crosshair. Keyframes must repeat the full chain (a keyframe
// transform replaces the base one), hence this helper.
const rpgTransform = (dxPx, dyPx) =>
  `translate(calc(25% + ${dxPx}px), ${dyPx}px) perspective(800px) rotateX(14deg)`;

// Sci-fi HUD palette: dark glass panels, one luminous accent — a neon take
// on the theme secondary color (#e85426), readable on white plans AND on
// dark scans — soft glow on the reticle readouts.
const ACCENT = "#ff6a2b";
const ACCENT_DIM = "rgba(255, 106, 43, 0.5)";
const ACCENT_FAINT = "rgba(255, 106, 43, 0.16)";
const TEXT = "rgba(255, 244, 236, 0.92)";
const TEXT_DIM = "rgba(255, 244, 236, 0.55)";
const PANEL_BG = "rgba(8, 12, 18, 0.66)";
const GLOW = `0 0 6px rgba(255, 106, 43, 0.85), 0 0 1px #000`;
const MONO = "ui-monospace, 'SF Mono', Menlo, 'Roboto Mono', monospace";
// Chamfered corners (top-right / bottom-left) of the panels.
const CHAMFER =
  "polygon(0 0, calc(100% - 12px) 0, 100% 12px, 100% 100%, 12px 100%, 0 calc(100% - 12px))";

const JET_MODE_LABELS = {
  CONE: "Conique",
  FLAT_H: "Plat horizontal",
  FLAT_V: "Plat vertical",
};

const TOOL_LABELS = {
  PAINT: "Peinture",
  LANCE: "Lance",
  MEASURE: "Télémètre",
};

// Paint tool: colour of the action tag under the reticle per brush tone
// (meshBrushOverlayStore cursor.tone).
const PAINT_TONE_COLORS = {
  REFUSED: "#ff5a5a",
  REMOVE: "rgba(255, 244, 236, 0.75)",
};

// Walk-mode overlay of the 3D view: the org-configured weapon image of the
// current tool (features.walkMode.rpgImageUrl for the lance,
// .measureImageUrl for the laser meter, both resolved from Data/<orga>/ by
// resolveAppConfig) bottom-center, a reticle at the screen center with the
// live readouts under it (distance to the aimed surface, live measure
// length), and a game-style panel in the bottom-left corner — clear of the
// weapon — with the tool tabs, the tool body (nozzle shape / aperture tuned
// with B / + / -, the measure progress, or the brush options of the paint
// tool switched with F / E / A) and the key legend. With the paint tool, the
// action of a shot on the part aimed at (« Peindre », « Retirer », the
// refusal reason… — the brush's cursor helper) is shown under the reticle.
// Without a
// resolved image, only the reticle and the panel are displayed. The weapon
// idle-sways and recoils while spraying (firingUntil from the
// shootAimStore). Pure DOM, pointer-transparent.
export default function ShootLanceOverlayThreed() {
  const walkActive = useSelector((s) => s.threedEditor.walkMode.active);
  const rpgImageUrl = useSelector(
    (s) => s.appConfig.value?.features?.walkMode?.rpgImageUrl
  );
  const measureImageUrl = useSelector(
    (s) => s.appConfig.value?.features?.walkMode?.measureImageUrl
  );

  const {
    tool,
    paintAvailable,
    paintHasTemplate,
    firingUntil,
    jetMode,
    spreadDeg,
    targetDistM,
    measureHasStart,
    measureLiveM,
    measureCount,
    freeClimb,
  } = useSyncExternalStore(subscribeShoot, getShootState);

  // Firing flag re-derived when the spray ends (recoil animation stops).
  const [firing, setFiring] = useState(false);
  useEffect(() => {
    const remaining = firingUntil - Date.now();
    if (remaining <= 0) {
      setFiring(false);
      return;
    }
    setFiring(true);
    const timeout = setTimeout(() => setFiring(false), remaining);
    return () => clearTimeout(timeout);
  }, [firingUntil]);

  if (!walkActive) return null;

  // The paint tool has no weapon image.
  const weaponUrl =
    tool === PAINT_WALK_TOOL
      ? null
      : tool === "MEASURE"
        ? measureImageUrl
        : rpgImageUrl;

  return (
    <Box
      sx={{
        position: "absolute",
        inset: 0,
        pointerEvents: "none",
        overflow: "hidden",
        zIndex: 2,
        fontFamily: MONO,
        // Full placement chain in every keyframe, see rpgTransform.
        "@keyframes rpgSway": {
          from: { transform: rpgTransform(-4, 0) },
          to: { transform: rpgTransform(4, 0) },
        },
        "@keyframes rpgRecoil": {
          from: { transform: rpgTransform(0, 14) },
          to: { transform: rpgTransform(0, 0) },
        },
        "@keyframes rpgShake": {
          from: { transform: rpgTransform(-2, 1) },
          to: { transform: rpgTransform(2, -1) },
        },
        "@keyframes hudPop": {
          from: { transform: "scale(1.25)", opacity: 0.4 },
          to: { transform: "scale(1)", opacity: 1 },
        },
        "@keyframes hudBlink": {
          "0%, 100%": { opacity: 1 },
          "50%": { opacity: 0.35 },
        },
      }}
    >
      {/* Remount on tool switch so the sway restarts with the new image. */}
      {weaponUrl && (
        <WeaponImage
          key={tool}
          url={weaponUrl}
          firing={tool === "LANCE" && firing}
        />
      )}
      <Reticle armed={tool === "MEASURE" && measureHasStart} />
      <ReticleReadout
        tool={tool}
        targetDistM={targetDistM}
        measureHasStart={measureHasStart}
        measureLiveM={measureLiveM}
      />
      {/* jetMode is seeded by useWalkMode right after the spray controller
          is built — the guard covers the first render before that. */}
      {jetMode && (
        <HudPanel
          tool={tool}
          paintAvailable={paintAvailable}
          paintHasTemplate={paintHasTemplate}
          jetMode={jetMode}
          spreadDeg={spreadDeg}
          targetDistM={targetDistM}
          measureHasStart={measureHasStart}
          measureCount={measureCount}
          freeClimb={freeClimb}
        />
      )}
    </Box>
  );
}

const formatM = (m, decimals = 1) =>
  m == null ? "--.- m" : `${m.toFixed(decimals)} m`;

// ----- reticle ---------------------------------------------------------------

// Four ticks with a central gap + a dot, each stroke drawn twice (a dark
// wider stroke under the cyan one) so the reticle stays visible on white
// plans and light-grey scans; the ring appears while a measure is armed
// (first point shot).
function Reticle({ armed }) {
  const strokes = [
    { stroke: "rgba(0,0,0,0.75)", width: 4 },
    { stroke: ACCENT, width: 1.5 },
  ];
  return (
    <Box
      component="svg"
      viewBox="0 0 40 40"
      sx={{
        position: "absolute",
        left: "50%",
        top: "50%",
        transform: "translate(-50%, -50%)",
        width: 40,
        height: 40,
        filter: "drop-shadow(0 0 3px rgba(255,106,43,0.9))",
      }}
    >
      {strokes.map(({ stroke, width }) => (
        <g
          key={width}
          stroke={stroke}
          strokeWidth={width}
          strokeLinecap="round"
        >
          <line x1="20" y1="2" x2="20" y2="11" />
          <line x1="20" y1="29" x2="20" y2="38" />
          <line x1="2" y1="20" x2="11" y2="20" />
          <line x1="29" y1="20" x2="38" y2="20" />
          {armed && (
            <circle
              cx="20"
              cy="20"
              r="14"
              fill="none"
              strokeWidth={width === 1.5 ? 1 : 3}
              strokeDasharray="4 3"
              opacity={width === 1.5 ? 0.9 : 0.75}
            />
          )}
        </g>
      ))}
      <circle cx="20" cy="20" r="2.6" fill="rgba(0,0,0,0.75)" />
      <circle cx="20" cy="20" r="1.6" fill={ACCENT} />
    </Box>
  );
}

// Live numbers right under the reticle, each on a small dark tag with its
// label: the measure length while a first point is armed (LONGUEUR), the
// distance from the eye to the aimed surface (DISTANCE; dimmed when aiming
// the void).
function ReticleReadout({ tool, targetDistM, measureHasStart, measureLiveM }) {
  const showLive = tool === "MEASURE" && measureHasStart;
  // Paint tool: what a shot does on the part aimed at (brush helper).
  const { cursor } = useSyncExternalStore(
    subscribeMeshBrushOverlay,
    getMeshBrushOverlayState
  );
  const paintAction = tool === PAINT_WALK_TOOL ? cursor : null;
  return (
    <Box
      sx={{
        position: "absolute",
        left: "50%",
        top: "50%",
        transform: "translateX(-50%)",
        mt: "28px",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: "4px",
        whiteSpace: "nowrap",
      }}
    >
      {showLive && (
        <ReadoutTag label="Longueur" value={formatM(measureLiveM, 2)} big />
      )}
      {paintAction?.label && (
        <ReadoutTag
          label="Action"
          value={paintAction.label}
          color={PAINT_TONE_COLORS[paintAction.tone]}
          big
        />
      )}
      <ReadoutTag
        label="Distance"
        value={formatM(targetDistM)}
        dim={targetDistM == null}
      />
    </Box>
  );
}

function ReadoutTag({ label, value, big = false, dim = false, color = null }) {
  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "baseline",
        gap: 0.75,
        px: 1,
        py: "3px",
        bgcolor: PANEL_BG,
        backdropFilter: "blur(4px)",
        boxShadow: `inset 0 0 0 1px ${dim ? ACCENT_FAINT : ACCENT_DIM}`,
        clipPath:
          "polygon(0 0, calc(100% - 6px) 0, 100% 6px, 100% 100%, 6px 100%, 0 calc(100% - 6px))",
        opacity: dim ? 0.7 : 1,
      }}
    >
      <Box
        sx={{
          fontSize: 8,
          letterSpacing: 1.5,
          textTransform: "uppercase",
          color: TEXT_DIM,
        }}
      >
        {label}
      </Box>
      <Box
        sx={{
          fontSize: big ? 16 : 12,
          fontWeight: big ? 700 : 400,
          letterSpacing: 1,
          color: color ?? (dim ? TEXT_DIM : ACCENT),
          textShadow: dim || color ? "none" : GLOW,
        }}
      >
        {value}
      </Box>
    </Box>
  );
}

// ----- bottom-left panel -----------------------------------------------------

function HudPanel({
  tool,
  paintAvailable,
  paintHasTemplate,
  jetMode,
  spreadDeg,
  targetDistM,
  measureHasStart,
  measureCount,
  freeClimb,
}) {
  return (
    <Box
      sx={{
        position: "absolute",
        left: 20,
        bottom: 20,
        minWidth: 236,
        px: 1.5,
        pt: 1.25,
        pb: 1.25,
        display: "flex",
        flexDirection: "column",
        gap: 1,
        color: TEXT,
        bgcolor: PANEL_BG,
        backdropFilter: "blur(6px)",
        clipPath: CHAMFER,
        boxShadow: `inset 0 0 0 1px ${ACCENT_DIM}`,
        fontSize: 11,
        letterSpacing: 0.5,
        whiteSpace: "nowrap",
        // Luminous top edge.
        "&::before": {
          content: '""',
          position: "absolute",
          left: 0,
          top: 0,
          right: 12,
          height: 2,
          background: `linear-gradient(90deg, ${ACCENT}, transparent)`,
        },
      }}
    >
      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        <Box
          sx={{
            fontSize: 9,
            letterSpacing: 2,
            textTransform: "uppercase",
            color: ACCENT,
            opacity: 0.85,
          }}
        >
          Première personne
        </Box>
        <Box sx={{ flexGrow: 1 }} />
        <Key>P</Key>
        <Box sx={{ fontSize: 9, color: TEXT_DIM }}>quitter</Box>
      </Box>

      <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
        {WALK_TOOLS.filter(
          (key) => key !== PAINT_WALK_TOOL || paintAvailable
        ).map((key) => (
          <ToolTab
            // Remount the tab that just became active so its pop animation
            // replays on every tool switch.
            key={key === tool ? `${key}-active` : key}
            label={TOOL_LABELS[key]}
            active={key === tool}
          />
        ))}
        <Box sx={{ flexGrow: 1 }} />
        <Key>O</Key>
      </Box>

      {tool === PAINT_WALK_TOOL ? (
        <PaintBody hasTemplate={paintHasTemplate} />
      ) : tool === "MEASURE" ? (
        <MeasureBody
          targetDistM={targetDistM}
          measureHasStart={measureHasStart}
          measureCount={measureCount}
        />
      ) : (
        <JetBody jetMode={jetMode} spreadDeg={spreadDeg} />
      )}

      <Legend freeClimb={freeClimb} />
    </Box>
  );
}

// Paint tool: the armed template, then the brush options — the same state
// as the drawing helper (mapEditor slice), switched from the walk with
// F (part painted), E (extent of a shot) and A (« Créer une annotation »);
// G cycles Surface (sans gabarit) → Arête (sans gabarit) → the template
// (`hasTemplate`: one is known).
function PaintBody({ hasTemplate }) {
  const templateId = useSelector(selectMeshBrushTemplateId);
  // Without template: a shot creates an annotation « sans gabarit ».
  const templateless = useSelector(selectIsMeshBrushTemplateless);
  const draft = useSelector((s) => s.annotations.newAnnotation);
  const walkBrush = useSelector((s) =>
    isWalkBrushDrawingMode(s.mapEditor.enabledDrawingMode)
  );
  const partType = useSelector(selectMeshBrushPartType);
  const edgeScopeMode = useSelector((s) => s.mapEditor.edgeScopeMode);
  const faceScopeMode = useSelector((s) => s.mapEditor.meshBrushFaceScopeMode);
  const createAnnotation = useSelector(
    (s) => s.mapEditor.meshBrushCreateAnnotation
  );
  const templates = useAnnotationTemplates();
  const template = (templates ?? []).find((t) => t.id === templateId) ?? null;

  const isFace = partType === MESH_PAINT_PART_TYPES.FACE;
  const extentOptions = isFace
    ? [
        {
          key: FACE_SCOPE_MODES.FACET,
          label: "Isolée",
          active: faceScopeMode === FACE_SCOPE_MODES.FACET,
        },
        {
          key: FACE_SCOPE_MODES.SURFACE,
          label: "Continue",
          active: faceScopeMode === FACE_SCOPE_MODES.SURFACE,
        },
        {
          key: FACE_SCOPE_MODES.ANNOTATION,
          label: "Toutes",
          active: faceScopeMode === FACE_SCOPE_MODES.ANNOTATION,
        },
      ]
    : [
        {
          key: EDGE_SCOPE_MODES.SEGMENT,
          label: "Isolé",
          active: edgeScopeMode === EDGE_SCOPE_MODES.SEGMENT,
        },
        {
          key: EDGE_SCOPE_MODES.CONTINUOUS,
          label: "Continu",
          active: edgeScopeMode === EDGE_SCOPE_MODES.CONTINUOUS,
        },
        {
          key: EDGE_SCOPE_MODES.ANNOTATION,
          label: "Tout",
          active: edgeScopeMode === EDGE_SCOPE_MODES.ANNOTATION,
        },
      ];
  const rowSx = { display: "flex", alignItems: "center", gap: 0.5 };

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 0.5 }}>
      <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
        <Box
          sx={{
            width: 10,
            height: 10,
            flexShrink: 0,
            borderRadius: "2px",
            bgcolor:
              template || templateless
                ? getMeshPaintColor(template ?? draft, partType)
                : "transparent",
            boxShadow: `0 0 0 1px ${ACCENT_DIM}`,
          }}
        />
        <Box
          sx={{
            maxWidth: 220,
            overflow: "hidden",
            textOverflow: "ellipsis",
            fontSize: 11,
            color: ACCENT,
            textShadow: GLOW,
          }}
        >
          {templateless ? "Sans gabarit" : (template?.label ?? "Gabarit")}
        </Box>
      </Box>
      {walkBrush && (
        <Box sx={rowSx}>
          <Key>G</Key>
          <OptionChip label="Surface" active={templateless && isFace} />
          <OptionChip label="Arête" active={templateless && !isFace} />
          {(hasTemplate || !templateless) && (
            <OptionChip label="Gabarit" active={!templateless} />
          )}
        </Box>
      )}
      {!templateless && (
        <Box sx={rowSx}>
          <Key>F</Key>
          <OptionChip label="Face" active={isFace} />
          <OptionChip label="Arête" active={!isFace} />
        </Box>
      )}
      <Box sx={rowSx}>
        <Key>E</Key>
        {extentOptions.map(({ key, label, active }) => (
          <OptionChip key={key} label={label} active={active} />
        ))}
        <Hint>{isFace ? "faces de l'annotation" : "contour"}</Hint>
      </Box>
      {!templateless && (
        <Box sx={rowSx}>
          <Key>A</Key>
          <OptionChip label="Créer une annotation" active={createAnnotation} />
        </Box>
      )}
      <Box sx={rowSx}>
        <Key>Espace</Key>
        <Hint>{templateless ? "créer l'annotation" : "peindre / retirer"}</Hint>
      </Box>
    </Box>
  );
}

// One value of a brush option: lit when it is the current one.
function OptionChip({ label, active }) {
  return (
    <Box
      component="span"
      sx={{
        px: 0.75,
        height: 16,
        display: "inline-flex",
        alignItems: "center",
        fontSize: 9,
        fontWeight: 700,
        letterSpacing: 1,
        textTransform: "uppercase",
        color: active ? "#07111a" : TEXT_DIM,
        bgcolor: active ? ACCENT : "transparent",
        border: `1px solid ${active ? ACCENT : ACCENT_FAINT}`,
        borderRadius: "3px",
      }}
    >
      {label}
    </Box>
  );
}

// Lance: the three nozzle shapes with the active one highlighted (footprint
// glyphs: round patch / horizontal stripe / vertical stripe), the full
// nozzle aperture (2 x the physics half-angle) and the tuning keys.
function JetBody({ jetMode, spreadDeg }) {
  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 0.5 }}>
      <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
        {JET_MODES.map((mode) => (
          <JetModeChip
            key={mode === jetMode ? `${mode}-active` : mode}
            mode={mode}
            active={mode === jetMode}
          />
        ))}
        <Box sx={{ flexGrow: 1 }} />
        <Box sx={{ fontSize: 13, color: ACCENT, textShadow: GLOW }}>
          {(2 * spreadDeg).toFixed(1)}°
        </Box>
      </Box>
      <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
        <Key>Espace</Key>
        <Hint>projeter</Hint>
        <Key>B</Key>
        <Hint>buse</Hint>
        <Key>+</Key>
        <Key>−</Key>
        <Hint>ouverture</Hint>
      </Box>
    </Box>
  );
}

// Laser meter: the next expected shot and the number of cotes shot during
// this walk (persisted as COTE annotations; the live length lives under the
// reticle).
function MeasureBody({ targetDistM, measureHasStart, measureCount }) {
  const noTarget = targetDistM == null;
  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 0.5 }}>
      <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
        <StepDot done={measureHasStart} active={!measureHasStart} />
        <StepDot done={false} active={measureHasStart} />
        <Box
          sx={{
            fontSize: 11,
            color: noTarget ? TEXT_DIM : ACCENT,
            textShadow: noTarget ? "none" : GLOW,
            animation:
              measureHasStart && !noTarget ? "hudBlink 1.2s infinite" : "none",
          }}
        >
          {noTarget
            ? "Visez une surface"
            : measureHasStart
              ? "Point 2 : tirez"
              : "Point 1 : tirez"}
        </Box>
        <Box sx={{ flexGrow: 1 }} />
        <Box sx={{ fontSize: 10, color: TEXT_DIM }}>
          {measureCount} cote{measureCount > 1 ? "s" : ""}
        </Box>
      </Box>
      <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
        <Key>Espace</Key>
        <Hint>tirer</Hint>
        <Key>⌫</Key>
        <Hint>annuler</Hint>
      </Box>
    </Box>
  );
}

// Movement keys + the C toggle, on two lines to keep the panel narrow:
// with free climb on, obstacles no longer block and the walker stands on
// the highest surface (walls, roofs) — the chip makes the state obvious at
// a glance.
function Legend({ freeClimb }) {
  const rowSx = { display: "flex", alignItems: "center", gap: 0.5 };
  return (
    <Box
      sx={{
        display: "flex",
        flexDirection: "column",
        gap: 0.5,
        pt: 0.75,
        borderTop: `1px solid ${ACCENT_FAINT}`,
        fontSize: 10,
      }}
    >
      <Box sx={rowSx}>
        <Key>↑↓←→</Key>
        <Hint>marcher</Hint>
        <Key>Q</Key>
        <Key>S</Key>
        <Hint>regard</Hint>
        <Key>Z</Key>
        <Key>W</Key>
        <Hint>monter / descendre</Hint>
      </Box>
      <Box sx={rowSx}>
        <Key>R</Key>
        <Hint>course</Hint>
        <Key>V</Key>
        <Hint>vue 3D des scans</Hint>
        <Key>C</Key>
        <Hint>{freeClimb ? "franchissement libre" : "collisions actives"}</Hint>
        {freeClimb && (
          <Box
            key="free-climb"
            component="span"
            sx={{
              px: 0.75,
              height: 16,
              display: "inline-flex",
              alignItems: "center",
              fontSize: 9,
              fontWeight: 700,
              letterSpacing: 1.5,
              textTransform: "uppercase",
              color: "#07111a",
              bgcolor: ACCENT,
              boxShadow: `0 0 8px ${ACCENT_DIM}`,
              borderRadius: "3px",
              animation: "hudPop 160ms ease-out",
            }}
          >
            Libre
          </Box>
        )}
      </Box>
    </Box>
  );
}

// ----- atoms -------------------------------------------------------------------

function Key({ children }) {
  return (
    <Box
      component="span"
      sx={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        minWidth: 16,
        height: 16,
        px: "4px",
        fontSize: 9,
        fontWeight: 700,
        letterSpacing: 0.5,
        color: ACCENT,
        border: `1px solid ${ACCENT_DIM}`,
        borderBottomWidth: 2,
        borderRadius: "3px",
        bgcolor: "rgba(0,0,0,0.35)",
        lineHeight: 1,
      }}
    >
      {children}
    </Box>
  );
}

function Hint({ children }) {
  return (
    <Box component="span" sx={{ fontSize: 10, color: TEXT_DIM, mr: 0.5 }}>
      {children}
    </Box>
  );
}

function ToolTab({ label, active }) {
  return (
    <Box
      sx={{
        px: 1,
        height: 20,
        display: "flex",
        alignItems: "center",
        fontSize: 10,
        fontWeight: 700,
        letterSpacing: 1.5,
        textTransform: "uppercase",
        color: active ? "#07111a" : TEXT_DIM,
        bgcolor: active ? ACCENT : "transparent",
        border: `1px solid ${active ? ACCENT : ACCENT_DIM}`,
        boxShadow: active ? `0 0 8px ${ACCENT_DIM}` : "none",
        clipPath:
          "polygon(0 0, calc(100% - 6px) 0, 100% 6px, 100% 100%, 6px 100%, 0 calc(100% - 6px))",
        animation: active ? "hudPop 160ms ease-out" : "none",
      }}
    >
      {label}
    </Box>
  );
}

function StepDot({ done, active }) {
  return (
    <Box
      sx={{
        width: 8,
        height: 8,
        borderRadius: "50%",
        border: `1px solid ${done || active ? ACCENT : ACCENT_DIM}`,
        bgcolor: done ? ACCENT : "transparent",
        boxShadow: active ? `0 0 6px ${ACCENT}` : "none",
      }}
    />
  );
}

function JetModeChip({ mode, active }) {
  return (
    <Box
      aria-label={JET_MODE_LABELS[mode]}
      sx={{
        width: 26,
        height: 20,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        border: `1px solid ${active ? ACCENT : ACCENT_DIM}`,
        bgcolor: active ? ACCENT_FAINT : "transparent",
        boxShadow: active ? `0 0 6px ${ACCENT_DIM}` : "none",
        animation: active ? "hudPop 160ms ease-out" : "none",
      }}
    >
      <JetModeGlyph mode={mode} active={active} />
    </Box>
  );
}

// Footprint of the jet on the aimed surface: disc for the cone, stripes for
// the flat fans. Shapes are fill="currentColor" — the sx color carries the
// active/dimmed tint.
function JetModeGlyph({ mode, active }) {
  return (
    <Box
      component="svg"
      viewBox="0 0 20 20"
      sx={{
        width: 14,
        height: 14,
        color: active ? ACCENT : ACCENT_DIM,
      }}
    >
      {mode === "CONE" && (
        <circle cx="10" cy="10" r="5.5" fill="currentColor" />
      )}
      {mode === "FLAT_H" && (
        <rect
          x="3"
          y="8.5"
          width="14"
          height="3"
          rx="1.5"
          fill="currentColor"
        />
      )}
      {mode === "FLAT_V" && (
        <rect
          x="8.5"
          y="3"
          width="3"
          height="14"
          rx="1.5"
          fill="currentColor"
        />
      )}
    </Box>
  );
}

// Weapon image of the current tool (RPG lance / laser meter).
function WeaponImage({ url, firing }) {
  return (
    <Box
      component="img"
      src={url}
      alt=""
      // Queried at fire time (useWalkMode) to anchor the spray origin on the
      // gun nozzle (features.walkMode.muzzleAnchor, fractions of this rect).
      data-walk-rpg-weapon="true"
      sx={{
        position: "absolute",
        left: "50%",
        bottom: -6,
        transform: rpgTransform(0, 0),
        // The tilt pivots around the bottom edge (the held end of the gun).
        transformOrigin: "50% 100%",
        // Percentages resolve against the 3D view (absolutely positioned
        // inside the inset-0 overlay).
        maxHeight: "42%",
        maxWidth: "70%",
        filter: "drop-shadow(0 4px 8px rgba(0,0,0,0.45))",
        animation: firing
          ? "rpgRecoil 120ms ease-out, rpgShake 90ms linear 120ms infinite alternate"
          : "rpgSway 3s ease-in-out infinite alternate",
      }}
    />
  );
}
