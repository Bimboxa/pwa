import React from 'react';
import { useSelector } from 'react-redux';
import { Box, Typography, Stack, alpha } from '@mui/material';
import KeyboardReturnIcon from '@mui/icons-material/KeyboardReturn';

import KeyChip from './KeyChip';

import { RECTANGLE_PLACEMENT_MODES } from "Features/rectangles/utils/rectanglePlacement";
import useAutoLineHoverOffered from "Features/vectorImport/hooks/useAutoLineHoverOffered";

// `shortcuts` prop overrides the drawing-mode-derived list (e.g. the 3D
// OBJECT_3D placement mode shows its own rotation shortcuts).
export default function SectionShortcutHelpers({ shortcuts: shortcutsProp }) {
    // data

    const newAnnotationType = useSelector((s) => s.annotations.newAnnotation?.type);
    const enabledDrawingMode = useSelector((s) => s.mapEditor.enabledDrawingMode);
    const isReassignMode = enabledDrawingMode === "REASSIGN_TEMPLATE";
    const isLocalizedRepair = enabledDrawingMode === "LOCALIZED_REPAIR";
    const isJoinAnnotations = enabledDrawingMode === "JOIN_ANNOTATIONS";
    // Hover « Ligne auto » offered (base map with vectors): S toggles its
    // switch until the band has its first point — the flip row is shown as
    // disabled meanwhile.
    const autoLineHoverOffered = useAutoLineHoverOffered();
    const drawingHasFirstPoint = useSelector(
        (s) => s.mapEditor.drawingHasFirstPoint
    );
    const stripFlipDisabled = autoLineHoverOffered && !drawingHasFirstPoint;

    // Esc (« Terminer / Quitter ») is shown in the header of the helper
    // (SectionPanelDrawingHelper / PopperDrawingHelper) — not repeated here.
    // Note: loupe size / constraint-length shortcuts are shown inline inside
    // CardLoupe and SectionDrawingConstraints respectively — no longer here.
    const derivedShortcuts = isLocalizedRepair
        ? [
            { key: "Espace", label: "Valider la réparation" },
            { key: "Esc", label: "Annuler / Quitter" },
          ]
        : isJoinAnnotations
        ? [{ key: "Esc", label: "Quitter" }]
        : [
        ...(isReassignMode
            ? []
            : [{
                key: <KeyboardReturnIcon sx={{ fontSize: '1rem' }} />,
                label: "Terminer le dessin",
            }]),
        ...(newAnnotationType === "STRIP"
            ? [{
                key: "S",
                label: "Inverser le sens de la bande",
                disabled: stripFlipDisabled,
            }]
            : []),
        // RECTANGLE annotation being placed (1-click or 2-click tool): the
        // arrows rotate it instead of panning (InteractionLayer).
        ...(newAnnotationType === "RECTANGLE" &&
            RECTANGLE_PLACEMENT_MODES.includes(enabledDrawingMode)
            ? [
                { key: "← →", label: "Tourner le rectangle de 10°" },
                { key: "⇧ ← →", label: "Tourner le rectangle de 1°" },
                { key: "T", label: "Tourner le rectangle de 90°" },
            ]
            : []),
        ...([
            "POLYLINE_CLICK",
            "POLYGON_CLICK",
            "STRIP",
            "CUT_CLICK",
            "ADD_GUIDE_LINE",
        ].includes(enabledDrawingMode)
            ? [{ key: "T", label: "Basculer le dernier point en arc" }]
            : []),
    ];

    const shortcuts = shortcutsProp ?? derivedShortcuts;

    // No shortcut left (e.g. template reassignment: Esc is in the header).
    if (!shortcuts.length) return null;

    return (
        <Box
            sx={{
                backgroundColor: (theme) => alpha(theme.palette.background.paper, 0.8),
                backdropFilter: 'blur(8px)',
                borderRadius: 2,
                border: '1px solid',
                borderColor: 'divider',
                p: 2,
            }}
        >
            <Typography
                variant="subtitle2"
                sx={{
                    mb: 2,
                    fontWeight: 600,
                    color: 'text.secondary',
                    textTransform: 'uppercase',
                    letterSpacing: 1,
                    fontSize: '0.75rem'
                }}
            >
                Raccourcis Clavier
            </Typography>

            <Stack spacing={1.5}>
                {shortcuts.map((shortcut, index) => (
                    <Box
                        key={index}
                        sx={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 2
                        }}
                    >
                        <Typography
                            variant="body2"
                            sx={{
                                color: shortcut.disabled ? 'text.disabled' : 'text.primary',
                                fontSize: '0.85rem',
                            }}
                        >
                            {shortcut.label}
                        </Typography>

                        <Box sx={{ display: 'flex', opacity: shortcut.disabled ? 0.35 : 1 }}>
                            <KeyChip>{shortcut.key}</KeyChip>
                        </Box>
                    </Box>
                ))}
            </Stack>
        </Box>
    );
}
