import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

import { Box, IconButton, InputBase, Tooltip, Typography } from "@mui/material";
import ArrowDropDownIcon from "@mui/icons-material/ArrowDropDown";
import Check from "@mui/icons-material/Check";
import Close from "@mui/icons-material/Close";
import DragIndicatorIcon from "@mui/icons-material/DragIndicator";

import { getDropIndicatorSx } from "Features/baseMaps/utils/baseMapDropPosition";

import ChipsBaseMapControls from "./ChipsBaseMapControls";

// ---------------------------------------------------------------------------
// RowBaseMapInList — one base map of the "Fonds de plan" list, left to right:
// drag handle | name (+ version chip) | controls (ChipsBaseMapControls:
// « 3D » button, annotations badge, clip box, clipping plane, vectors,
// image eye) | actions. The handle (shown on hover, `canDrag`) reorders the
// row inside its listing — the row must live in a dnd-kit SortableContext.
// The name wraps on several lines rather than being truncated.
// Presentational: SectionBaseMapsList resolves the states (main / 2D / 3D)
// and hands the toggles over. `imageEye` / `annotationsBadge` are null when
// the control does not apply (an empty slot keeps the columns aligned).
// `actions`: an optional trailing node (the "…" menu of the Fonds de plan
// module). `renaming`: inline rename mode — the name becomes an input and
// the right-hand controls give way to the confirm / cancel buttons.
// ---------------------------------------------------------------------------

export default function RowBaseMapInList({
  id,
  listingId, // the folder of the row (dnd data: cross-folder drops)
  name,
  canDrag = false,
  dropIndicator = null, // null | "BEFORE" | "INSIDE" | "AFTER" (dnd target)
  isMain,
  imageEye, // null | { on, onToggle }
  annotationsBadge, // null | { count, on, onToggle } — onToggle null = plain
  scanButton, // null | { on, disabled, disabledTooltip?, onToggle }
  // null | { on, onToggle, layers?: [{ name, count, on }], onToggleLayer?,
  // onSetAllLayers? } — imported vectors shown, layers of the source file
  vectorButton = null,
  clipButton = null, // null | { on, onToggle } — cut by this base map (3D)
  clipBoxButton = null, // null | { on, onToggle } — clip box shown (3D)
  versionChip, // null | { label, onOpen }
  actions = null, // null | ReactNode
  renaming = null, // null | { value, onChange, onConfirm, onCancel }
  onSelect,
}) {
  // strings

  const selectS = "Sélectionner ce fond de plan";
  const versionS = "Changer de version";

  // data

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id,
    disabled: !canDrag,
    data: { type: "baseMap", listingId },
  });

  // render

  if (renaming) {
    return (
      <Box
        ref={setNodeRef}
        {...attributes}
        onClick={(e) => e.stopPropagation()}
        style={{ transform: CSS.Transform.toString(transform), transition }}
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 0.5,
          pl: 1,
          pr: 0.5,
          py: 0.25,
          borderBottom: "1px solid",
          borderColor: "panel.border",
          borderLeft: "3px solid",
          borderLeftColor: isMain ? "secondary.main" : "transparent",
        }}
      >
        <InputBase
          value={renaming.value}
          onChange={(e) => renaming.onChange(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter") renaming.onConfirm();
            else if (e.key === "Escape") renaming.onCancel();
          }}
          autoFocus
          sx={{ fontSize: "0.875rem", flex: 1, minWidth: 0 }}
        />
        <IconButton
          size="small"
          onClick={renaming.onConfirm}
          sx={{ color: "success.main", p: 0.25 }}
        >
          <Check sx={{ fontSize: 16 }} />
        </IconButton>
        <IconButton
          size="small"
          onClick={renaming.onCancel}
          sx={{ color: "error.main", p: 0.25 }}
        >
          <Close sx={{ fontSize: 16 }} />
        </IconButton>
      </Box>
    );
  }

  return (
    <Box
      ref={setNodeRef}
      {...attributes}
      onClick={isMain ? undefined : onSelect}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.4 : 1,
      }}
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 0.75,
        pl: 0.25,
        pr: 1,
        py: 0.5,
        "&:hover .drag-handle": { opacity: canDrag ? 1 : 0 },
        borderBottom: "1px solid",
        borderColor: "panel.border",
        // Main (selected) row: the dark pill of the top bar base map
        // selector (BaseMapSelectorInMapEditorV2) — black background, white
        // name, grey "off" chips — plus the 3px secondary left border.
        borderLeft: "3px solid",
        borderLeftColor: isMain ? "secondary.main" : "transparent",
        cursor: isMain ? "default" : "pointer",
        bgcolor: isMain ? "#252525" : "transparent",
        "&:hover": {
          bgcolor: (theme) => (isMain ? "#333" : theme.palette.panel.headerBg),
        },
        ...getDropIndicatorSx(dropIndicator),
      }}
    >
      {/* Drag handle — far left, on hover (reorder inside the listing) */}
      <Box
        className="drag-handle"
        {...(canDrag ? listeners : {})}
        onClick={(e) => e.stopPropagation()}
        sx={{
          display: "flex",
          alignItems: "center",
          flexShrink: 0,
          cursor: canDrag ? "grab" : "default",
          opacity: 0,
          transition: "opacity 0.15s",
          touchAction: "none",
        }}
      >
        <DragIndicatorIcon sx={{ fontSize: 16, color: "panel.textLight" }} />
      </Box>

      {/* Name */}
      <Tooltip title={isMain ? "" : selectS} disableInteractive>
        <Typography
          variant="body2"
          sx={{
            flex: 1,
            minWidth: 0,
            // several lines rather than an ellipsis
            overflowWrap: "anywhere",
            lineHeight: 1.25,
            fontWeight: isMain ? 700 : 400,
            color: isMain ? "#ffffff" : "panel.textPrimary",
          }}
        >
          {name}
        </Typography>
      </Tooltip>

      {/* Version chip (Viewer module, main row with several versions) */}
      {versionChip && (
        <Tooltip title={versionS} disableInteractive>
          <Box
            role="button"
            onClick={(e) => {
              e.stopPropagation();
              versionChip.onOpen(e);
            }}
            sx={{
              display: "flex",
              alignItems: "center",
              px: 0.5,
              borderRadius: "8px",
              border: "1px solid",
              // Main row only: on the dark background.
              borderColor: "rgba(255,255,255,0.25)",
              cursor: "pointer",
              flexShrink: 0,
              "&:hover": { bgcolor: "#333" },
            }}
          >
            <Typography
              variant="caption"
              noWrap
              sx={{ color: "grey.300", maxWidth: 70 }}
            >
              {versionChip.label}
            </Typography>
            <ArrowDropDownIcon sx={{ fontSize: 16, color: "grey.400" }} />
          </Box>
        </Tooltip>
      )}

      {/* Controls: « 3D » | annotations badge | clip box | clipping plane
          | vectors (+ layers) | image eye (far right slot, kept empty when
          it does not apply) */}
      <ChipsBaseMapControls
        dark={isMain}
        keepEyeSlot
        scanButton={scanButton}
        annotationsBadge={annotationsBadge}
        clipBoxButton={clipBoxButton}
        clipButton={clipButton}
        vectorButton={vectorButton}
        imageEye={imageEye}
      />

      {/* Trailing actions ("…" menu of the Fonds de plan module) */}
      {actions && (
        <Box
          onClick={(e) => e.stopPropagation()}
          sx={{ display: "flex", alignItems: "center", flexShrink: 0 }}
        >
          {actions}
        </Box>
      )}
    </Box>
  );
}
