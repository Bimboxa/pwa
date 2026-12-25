import { useState, useMemo } from "react";
import { useSelector, useDispatch } from "react-redux";

// MUI
import {
    Box,
    Typography,
    List,
    ListItem,
    ListItemButton,
    ListItemText,
    ListItemIcon,
    ListSubheader,
    IconButton,
    createTheme,
    ThemeProvider,
    useTheme,
    InputBase,
    Popover,
    ButtonBase,
    Tooltip
} from "@mui/material";

// Icons
import AddIcon from "@mui/icons-material/Add";
import MapIcon from "@mui/icons-material/Map";
import KeyboardArrowDownIcon from "@mui/icons-material/KeyboardArrowDown";
import ArrowDropDownIcon from "@mui/icons-material/ArrowDropDown";
import EditIcon from "@mui/icons-material/Edit";
import CheckIcon from "@mui/icons-material/Check";
import CloseIcon from "@mui/icons-material/Close";
import LayersIcon from "@mui/icons-material/Layers";
import ContentCutIcon from "@mui/icons-material/ContentCut";
import PolylineIcon from "@mui/icons-material/Polyline";
import ViewInArIcon from "@mui/icons-material/ViewInAr";

// Redux & Hooks
import { setSelectedMainBaseMapId, setSelectedBaseMapsListingId, setShowCreateBaseMapSection } from "Features/mapEditor/mapEditorSlice";
import useUpdateEntity from "Features/entities/hooks/useUpdateEntity";
import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";
import useBaseMaps from "../hooks/useBaseMaps";
import useDetailBaseMaps from "../hooks/useDetailBaseMaps";
import useProjectBaseMapListings from "../hooks/useProjectBaseMapListings";
import useAnnotationsCountByBaseMapId from "Features/annotations/hooks/useAnnotationsCountByBaseMapId";
import useMainBaseMapVisibilityToggles from "../hooks/useMainBaseMapVisibilityToggles";
import useBaseMapComponentToggles from "../hooks/useBaseMapComponentToggles";
import useBlocksBaseMaps from "Features/blocks/hooks/useBlocksBaseMaps";
import MenuBaseMapVectorLayers from "./MenuBaseMapVectorLayers";
import SheetBaseMapsPhone from "./SheetBaseMapsPhone";

// Mirrors the main row of the base maps list (SectionBaseMapsList) for the
// main baseMap: a layers "eye" toggling the image visibility in the DISPLAYED
// editor, 2D or 3D (`showImageToggle`), the name, and a badge with its
// annotations count toggling their visibility (same shared state as the list).
// When the main baseMap carries other components — imported vectors, a
// clipping plane, a 3D model — their toggles follow the eye, with the icons
// and the state of the list row (useBaseMapComponentToggles). The vectors
// chip holds a small dropdown arrow opening the menu of the layers of the
// source file (MenuBaseMapVectorLayers, same menu as the list row).
// Editing a baseMap is done from the BaseMaps module, not from this popover.
export default function BaseMapSelectorInMapEditorV2({ showImageToggle = false }) {
    // strings
    const createS = "Créer un fond de plan";
    const hideImageS = "Masquer l'image du fond de plan";
    const showImageS = "Afficher l'image du fond de plan";
    const hideAnnotationsS = "Masquer les annotations";
    const showAnnotationsS = "Afficher les annotations";
    const hideVectorS = "Masquer les données vectorielles du fond de plan";
    const showVectorS = "Afficher les données vectorielles du fond de plan";
    const vectorLayersS = "Calques et options des vecteurs";
    const clipOnS = "Désactiver la coupe par ce fond de plan";
    const clipOffS =
        "Activer la coupe par ce fond de plan (masque les annotations et le nuage de points hors de sa tranche)";
    const clipBoxOnS = "Masquer la boîte de coupe";
    const clipBoxOffS = "Afficher la boîte de coupe";
    const hideScanS = "Masquer la 3D du fond de plan (scan ou maillage)";
    const showScanS = "Afficher la 3D du fond de plan (scan ou maillage)";
    const scanOffS = "3D non affichée (Affichage 3D : projection / masqué)";

    const dispatch = useDispatch();

    // The local dark theme below drops the app palette: read the global
    // secondary (the chips' "image on" color) before entering the provider.
    const appTheme = useTheme();
    const secondaryMain = appTheme.palette.secondary.main;
    const secondaryContrast = appTheme.palette.secondary.contrastText;

    const activeBaseMap = useMainBaseMap();
    const { value: baseMaps = [] } = useBaseMaps({});
    const detailBaseMaps = useDetailBaseMaps() ?? [];
    const blocksBaseMaps = useBlocksBaseMaps();
    const listings = useProjectBaseMapListings() ?? [];
    const updateEntity = useUpdateEntity();

    const showCreateBaseMapSection = useSelector((s) => s.mapEditor.showCreateBaseMapSection);
    // Same rule as the base maps list: in the BaseMaps module the drawing
    // annotations are not loaded unless the panel switch loads them.
    const hideAnnotationsBadge = useSelector(
        (s) => s.viewers.selectedViewerKey === "BASE_MAPS" && !s.baseMapEditor.showAnnotations
    );
    const annotationsCountByBaseMapId = useAnnotationsCountByBaseMapId({ allFamilies: true });
    const annotationsCount = annotationsCountByBaseMapId[activeBaseMap?.id] ?? 0;
    const { imageOn, annotationsOn, toggleImage, toggleAnnotations } =
        useMainBaseMapVisibilityToggles();
    const { getScanButton, getVectorButton, getClipButton, getClipBoxButton } =
        useBaseMapComponentToggles();

    const [anchorEl, setAnchorEl] = useState(null);
    const [editingMapId, setEditingMapId] = useState(null);
    const [vectorMenuAnchorEl, setVectorMenuAnchorEl] = useState(null);
    const [tempName, setTempName] = useState("");

    // Phone layout: the list is a sheet of thumbnail cards
    // (SheetBaseMapsPhone), the popover rows are too small for a finger.
    const isPhoneLayout = useSelector((s) => s.layout.deviceType === "MOBILE");
    const open = Boolean(anchorEl);

    const darkTheme = useMemo(() => createTheme({
        palette: {
            mode: 'dark',
            background: { paper: '#1e1e1e' },
            primary: { main: '#90caf9' }
        }
    }), []);

    // --- Helpers ---

    const groups = useMemo(() => {
        const byListing = new Map();
        for (const bm of baseMaps) {
            const key = bm.listingId ?? "__none__";
            if (!byListing.has(key)) byListing.set(key, []);
            byListing.get(key).push(bm);
        }
        // ordered by the project listings order, then any leftover groups
        const ordered = [];
        for (const listing of listings) {
            if (byListing.has(listing.id)) {
                ordered.push({ listing, baseMaps: byListing.get(listing.id) });
                byListing.delete(listing.id);
            }
        }
        for (const [key, bms] of byListing) {
            ordered.push({ listing: { id: key, name: "Autres" }, baseMaps: bms });
        }
        // Detail baseMaps belong to no listing: appended as their own group,
        // listed from their raw records (no BaseMap instance, no rename).
        if (detailBaseMaps.length > 0) {
            ordered.push({ listing: { id: "__DETAILS__", name: "Détails" }, baseMaps: detailBaseMaps });
        }
        // Blocks base maps (Features/blocks) belong to no listing either:
        // last group, from their raw records too (no rename).
        if (blocksBaseMaps?.length > 0) {
            ordered.push({ listing: { id: "__BLOCKS__", name: "Blocs" }, baseMaps: blocksBaseMaps });
        }
        return ordered;
    }, [baseMaps, listings, detailBaseMaps, blocksBaseMaps]);

    // Round chips of the components the main baseMap carries, after the eye.
    const vectorButton = getVectorButton(activeBaseMap);
    const clipButton = getClipButton(activeBaseMap);
    const clipBoxButton = getClipBoxButton(activeBaseMap);
    const scanButton = getScanButton(activeBaseMap);
    const componentChips = [
        showImageToggle && {
            key: "image",
            on: imageOn,
            onToggle: toggleImage,
            title: imageOn ? hideImageS : showImageS,
            icon: <LayersIcon sx={{ fontSize: 14 }} />,
        },
        vectorButton && {
            ...vectorButton,
            key: "vector",
            title: vectorButton.disabled
                ? (vectorButton.disabledTooltip ?? showVectorS)
                : vectorButton.on
                    ? hideVectorS
                    : showVectorS,
            icon: <PolylineIcon sx={{ fontSize: 14 }} />,
            // pack-based vectors: dropdown arrow inside the chip
            hasMenu: Boolean(vectorButton.layers),
        },
        clipButton && {
            ...clipButton,
            key: "clip",
            title: clipButton.on ? clipOnS : clipOffS,
            icon: <ContentCutIcon sx={{ fontSize: 13 }} />,
        },
        clipBoxButton && {
            ...clipBoxButton,
            key: "clipBox",
            title: clipBoxButton.on ? clipBoxOnS : clipBoxOffS,
            icon: <ViewInArIcon sx={{ fontSize: 14 }} />,
        },
        scanButton && {
            ...scanButton,
            key: "scan",
            title: scanButton.disabled
                ? (scanButton.disabledTooltip ?? scanOffS)
                : scanButton.on
                    ? hideScanS
                    : showScanS,
            label: "3D",
        },
    ].filter(Boolean);

    // --- Handlers ---
    const handleOpen = (event) => setAnchorEl(event.currentTarget);
    const handleClose = () => { setAnchorEl(null); setEditingMapId(null); };
    const handleCreate = () => dispatch(setShowCreateBaseMapSection(true));
    const handleToggleChip = (e, chip) => {
        e.stopPropagation();
        if (!chip.disabled) chip.onToggle?.();
    };
    const handleOpenVectorMenu = (e) => {
        e.stopPropagation();
        // anchored on the chip, not on the small arrow
        setVectorMenuAnchorEl(e.currentTarget.parentElement);
    };
    const handleToggleAnnotations = (e) => {
        e.stopPropagation();
        toggleAnnotations();
    };

    const handleSelectMap = (map) => {
        if (editingMapId === map.id) return;
        dispatch(setSelectedMainBaseMapId(map.id));
        // Keep the listing selection in sync: baseMap creation & url params
        // still read selectedBaseMapsListingId.
        if (map.listingId) dispatch(setSelectedBaseMapsListingId(map.listingId));
        handleClose();
    };

    if (showCreateBaseMapSection) return null;

    return (
        <ThemeProvider theme={darkTheme}>
            {/* minWidth 0 down to the name: in a narrow bar (phone) the name is
                truncated, the chips, the count and the "+" stay reachable */}
            <Box sx={{ display: "flex", justifyContent: "center", minWidth: 0 }}>
                {/* Single dark pill: selector (ButtonBase) + create affordance (IconButton) */}
                <Box
                    sx={{
                        display: "inline-flex",
                        alignItems: "center",
                        minWidth: 0,
                        maxWidth: 1,
                        height: 32,
                        pr: 0.5,
                        borderRadius: 20,
                        // Utilisation des gris MUI
                        bgcolor: open ? "grey.800" : "#252525",
                        border: "1px solid",
                        borderColor: open ? "grey.600" : "rgba(255,255,255,0.1)",
                        transition: "all 0.2s ease",
                        "&:hover": {
                            bgcolor: open ? "grey.700" : "#333",
                            borderColor: open ? "grey.500" : "rgba(255,255,255,0.3)",
                        },
                    }}
                >
                    <ButtonBase
                        onClick={handleOpen}
                        sx={{
                            height: "100%",
                            minWidth: 0,
                            // shrunk: the overflow goes to the name, not to
                            // the chips on the left
                            justifyContent: "flex-start",
                            pl: componentChips.length > 0 ? 0.5 : 2,
                            pr: 1.5,
                            borderRadius: "20px 0 0 20px",
                        }}
                    >
                        {componentChips.map((chip, index) => (
                            <Tooltip key={chip.key} title={chip.title}>
                                <Box
                                    component="span"
                                    role="button"
                                    aria-label={chip.title}
                                    aria-disabled={chip.disabled || undefined}
                                    onClick={(e) => handleToggleChip(e, chip)}
                                    sx={{
                                        display: "inline-flex",
                                        alignItems: "center",
                                        justifyContent: "center",
                                        // icon chips are round, the « 3D » label chip a pill
                                        minWidth: 24,
                                        height: 24,
                                        px: chip.label ? 0.75 : 0,
                                        ...(chip.hasMenu && { pl: 0.75, pr: 0 }),
                                        mr: index === componentChips.length - 1 ? 1 : 0.5,
                                        flexShrink: 0,
                                        borderRadius: "12px",
                                        bgcolor: chip.on ? secondaryMain : "grey.700",
                                        color: chip.on ? secondaryContrast : "grey.400",
                                        border: "1px solid",
                                        borderColor: chip.on ? "transparent" : "rgba(255,255,255,0.25)",
                                        opacity: chip.disabled ? 0.6 : 1,
                                        cursor: chip.disabled ? "default" : "pointer",
                                        transition: "0.2s",
                                        "&:hover": { filter: chip.disabled ? "none" : "brightness(1.15)" },
                                    }}
                                >
                                    {chip.icon ?? (
                                        <Typography
                                            variant="caption"
                                            sx={{ fontWeight: 600, lineHeight: 1, color: "inherit" }}
                                        >
                                            {chip.label}
                                        </Typography>
                                    )}
                                    {chip.hasMenu && (
                                        <Tooltip title={vectorLayersS}>
                                            <Box
                                                component="span"
                                                role="button"
                                                aria-label={vectorLayersS}
                                                onClick={handleOpenVectorMenu}
                                                // the arrow has its own tooltip
                                                onMouseOver={(e) => e.stopPropagation()}
                                                sx={{
                                                    display: "inline-flex",
                                                    alignItems: "center",
                                                    justifyContent: "center",
                                                    // wide enough to be clicked without
                                                    // hitting the toggle next to it
                                                    width: 24,
                                                    height: 22,
                                                    ml: 0.5,
                                                    borderLeft: "1px solid rgba(255,255,255,0.3)",
                                                    borderRadius: "0 11px 11px 0",
                                                    cursor: "pointer",
                                                    "&:hover": { bgcolor: "rgba(255,255,255,0.25)" },
                                                }}
                                            >
                                                <ArrowDropDownIcon sx={{ fontSize: 18 }} />
                                            </Box>
                                        </Tooltip>
                                    )}
                                </Box>
                            </Tooltip>
                        ))}
                        <Typography
                            variant="body2"
                            noWrap
                            sx={{
                                minWidth: 32,
                                fontWeight: 600,
                                mr: 1,
                                // Texte légèrement grisé quand ouvert pour adoucir
                                color: open ? "grey.300" : "#ffffff",
                                fontSize: "0.85rem"
                            }}
                        >
                            {activeBaseMap?.name || "Sélectionner un plan"}
                        </Typography>
                        {activeBaseMap && !hideAnnotationsBadge && (
                            <Tooltip title={annotationsOn ? hideAnnotationsS : showAnnotationsS}>
                                <Box
                                    component="span"
                                    role="button"
                                    aria-label={annotationsOn ? hideAnnotationsS : showAnnotationsS}
                                    onClick={handleToggleAnnotations}
                                    sx={{
                                        minWidth: 24,
                                        flexShrink: 0,
                                        px: 0.75,
                                        py: 0.125,
                                        mr: 1,
                                        borderRadius: "8px",
                                        display: "inline-flex",
                                        alignItems: "center",
                                        justifyContent: "center",
                                        bgcolor: annotationsOn ? secondaryMain : "transparent",
                                        border: "1px solid",
                                        borderColor: annotationsOn ? "transparent" : "rgba(255,255,255,0.35)",
                                        transition: "0.2s",
                                        "&:hover": { filter: "brightness(1.15)", borderColor: "rgba(255,255,255,0.6)" },
                                    }}
                                >
                                    <Typography
                                        variant="caption"
                                        sx={{
                                            fontWeight: 600,
                                            lineHeight: 1.4,
                                            color: annotationsOn ? secondaryContrast : "grey.500",
                                        }}
                                    >
                                        {annotationsCount}
                                    </Typography>
                                </Box>
                            </Tooltip>
                        )}
                        <KeyboardArrowDownIcon
                            sx={{
                                fontSize: 18,
                                flexShrink: 0,
                                color: open ? "grey.500" : "rgba(255,255,255,0.7)",
                                transform: open ? 'rotate(180deg)' : 'none',
                                transition: '0.2s'
                            }}
                        />
                    </ButtonBase>
                    {/* Thin vertical separator between the selector and the "+" */}
                    <Box sx={{ width: "1px", height: 16, bgcolor: "rgba(255,255,255,0.2)", flexShrink: 0 }} />
                    <Tooltip title={createS}>
                        <IconButton
                            size="small"
                            aria-label={createS}
                            onClick={handleCreate}
                            sx={{
                                ml: 0.5,
                                width: 24,
                                height: 24,
                                flexShrink: 0,
                                color: "rgba(255,255,255,0.7)",
                                transition: "0.2s",
                                "&:hover": {
                                    bgcolor: "rgba(255,255,255,0.12)",
                                    color: "#ffffff",
                                },
                            }}
                        >
                            <AddIcon sx={{ fontSize: 16 }} />
                        </IconButton>
                    </Tooltip>
                </Box>
            </Box>

            <Popover
                open={open && !isPhoneLayout}
                anchorEl={anchorEl}
                onClose={handleClose}
                anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
                transformOrigin={{ vertical: 'top', horizontal: 'center' }}
                slotProps={{
                    paper: {
                        sx: {
                            width: 320,
                            mt: 1,
                            borderRadius: 2,
                            backgroundImage: "none",
                            bgcolor: "#1e1e1e",
                            boxShadow: "0px 8px 24px rgba(0,0,0,0.6)",
                            border: "1px solid",
                            borderColor: "grey.800",
                            overflow: "hidden",
                            display: "flex",
                            flexDirection: "column",
                            // Cap the menu height (viewport-aware): the list
                            // scrolls, the footer stays visible.
                            maxHeight: "min(60vh, 480px)"
                        }
                    }
                }}
            >
                {groups.length === 0 ? (
                    <Box sx={{ p: 2 }}>
                        <Typography variant="body2" color="grey.500">
                            Aucun fond de plan dans ce projet.
                        </Typography>
                    </Box>
                ) : (
                    <List dense sx={{ flex: 1, minHeight: 0, overflowY: 'auto', py: 0 }}>
                        {groups.map(({ listing, baseMaps: groupMaps }) => {
                            // Renaming goes through the listing entity machinery —
                            // not applicable to details / leftover fake listings.
                            const canRename = Boolean(listing?.table);

                            return (
                                <li key={listing.id}>
                                    <ul style={{ padding: 0 }}>
                                        <ListSubheader
                                            sx={{
                                                bgcolor: "#1e1e1e",
                                                color: "grey.500",
                                                fontSize: "0.7rem",
                                                lineHeight: "28px",
                                                textTransform: "uppercase",
                                                letterSpacing: 0.5,
                                            }}
                                        >
                                            {listing.name}
                                        </ListSubheader>
                                        {groupMaps.map((map) => {
                                            const isSelected = activeBaseMap?.id === map.id;
                                            const thumbnail = typeof map.getThumbnail === 'function'
                                                ? map.getThumbnail()
                                                : map.image?.thumbnail ?? null;

                                            return (
                                                <ListItem
                                                    key={map.id}
                                                    disablePadding
                                                    secondaryAction={
                                                        !canRename ? undefined : editingMapId === map.id ? (
                                                            <Box sx={{ display: 'flex' }}>
                                                                <IconButton
                                                                    size="small"
                                                                    onClick={(e) => { e.stopPropagation(); updateEntity(map.id, { name: tempName }, { listing }); setEditingMapId(null); }}
                                                                    sx={{ color: 'success.main' }}
                                                                >
                                                                    <CheckIcon fontSize="inherit" />
                                                                </IconButton>
                                                                <IconButton
                                                                    size="small"
                                                                    onClick={(e) => { e.stopPropagation(); setEditingMapId(null); }}
                                                                    sx={{ color: 'error.main' }}
                                                                >
                                                                    <CloseIcon fontSize="inherit" />
                                                                </IconButton>
                                                            </Box>
                                                        ) : (
                                                            <IconButton
                                                                size="small"
                                                                className="edit-icon"
                                                                onClick={(e) => { e.stopPropagation(); setEditingMapId(map.id); setTempName(map.name); }}
                                                                sx={{ opacity: 0, transition: '0.2s' }}
                                                            >
                                                                <EditIcon fontSize="inherit" />
                                                            </IconButton>
                                                        )
                                                    }
                                                    sx={{
                                                        '&:hover .edit-icon': { opacity: 1 },
                                                        // Surbrillance en gris foncé au lieu de bleu
                                                        bgcolor: isSelected ? "rgba(255, 255, 255, 0.05)" : 'transparent'
                                                    }}
                                                >
                                                    <ListItemButton onClick={() => handleSelectMap(map)} sx={{ py: 1 }}>
                                                        <ListItemIcon sx={{ minWidth: 36 }}>
                                                            {isSelected ? (
                                                                <CheckIcon sx={{ color: "grey.300" }} fontSize="small" />
                                                            ) : thumbnail ? (
                                                                <Box component="img" src={thumbnail} sx={{ width: 24, height: 24, borderRadius: 0.5 }} />
                                                            ) : (
                                                                <MapIcon fontSize="small" sx={{ color: "grey.600" }} />
                                                            )}
                                                        </ListItemIcon>
                                                        {editingMapId === map.id ? (
                                                            <InputBase
                                                                value={tempName}
                                                                onChange={(e) => setTempName(e.target.value)}
                                                                onKeyDown={(e) => {
                                                                    e.stopPropagation();
                                                                    if (e.key === "Enter") {
                                                                        updateEntity(map.id, { name: tempName }, { listing });
                                                                        setEditingMapId(null);
                                                                    } else if (e.key === "Escape") {
                                                                        setEditingMapId(null);
                                                                    }
                                                                }}
                                                                onClick={(e) => e.stopPropagation()}
                                                                autoFocus
                                                                sx={{ color: "grey.100", fontSize: "0.875rem", flex: 1 }}
                                                            />
                                                        ) : (
                                                            <ListItemText
                                                                primary={map.name}
                                                                primaryTypographyProps={{
                                                                    variant: 'body2',
                                                                    color: isSelected ? "grey.100" : "grey.400",
                                                                    fontWeight: isSelected ? 600 : 400
                                                                }}
                                                            />
                                                        )}
                                                    </ListItemButton>
                                                </ListItem>
                                            );
                                        })}
                                    </ul>
                                </li>
                            );
                        })}
                    </List>
                )}

                <Box sx={{ p: 0.5, borderTop: '1px solid', borderColor: 'grey.800', display: 'flex', flexDirection: 'column', alignItems: 'stretch', flexShrink: 0 }}>
                    <ListItemButton
                        onClick={() => { handleCreate(); handleClose(); }}
                        sx={{ borderRadius: 1 }}
                    >
                        <ListItemIcon sx={{ minWidth: 32 }}><AddIcon fontSize="small" sx={{ color: "grey.400" }} /></ListItemIcon>
                        <ListItemText
                            primary="Nouveau fond de plan"
                            primaryTypographyProps={{ variant: 'body2', color: "grey.300", fontWeight: 600 }}
                        />
                    </ListItemButton>
                </Box>
            </Popover>
            {/* app theme: the phone sheet is not part of the dark pill either */}
            {isPhoneLayout && (
                <ThemeProvider theme={appTheme}>
                    <SheetBaseMapsPhone
                        open={open}
                        onClose={handleClose}
                        groups={groups}
                        selectedBaseMapId={activeBaseMap?.id}
                        onSelect={handleSelectMap}
                        onCreate={() => { handleCreate(); handleClose(); }}
                    />
                </ThemeProvider>
            )}
            {/* app theme: the menu and its dialog are not part of the dark pill */}
            {vectorButton?.layers && (
                <ThemeProvider theme={appTheme}>
                    <MenuBaseMapVectorLayers
                        anchorEl={vectorMenuAnchorEl}
                        onClose={() => setVectorMenuAnchorEl(null)}
                        vectorButton={vectorButton}
                    />
                </ThemeProvider>
            )}
        </ThemeProvider>
    );
}
