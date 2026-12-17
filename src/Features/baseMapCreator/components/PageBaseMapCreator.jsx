import { useEffect } from "react"
import { useSelector, useDispatch } from "react-redux"

import { setPageNumber } from "Features/baseMapCreator/baseMapCreatorSlice"
import { setRotate, setPdfFile, setTempBaseMaps, setBlueprintScale, setBaseMapName, setOrientation, setOneBaseMapPerPage, setCreating, setCreatorLeftTab, resetPdfVectors } from "Features/baseMapCreator/baseMapCreatorSlice"

import usePdfDocument from "Features/pdf/hooks/usePdfDocument"
import usePdfThumbnails from "Features/pdf/hooks/usePdfThumbnails"
import usePdfPageIntrinsicRotation from "Features/pdf/hooks/usePdfPageIntrinsicRotation"
import usePdfPageImageUrl from "../hooks/usePdfPageImageUrl"
import useProjectBaseMapListings from "Features/baseMaps/hooks/useProjectBaseMapListings"
import usePdfVectorSelection from "Features/pdfVectors/hooks/usePdfVectorSelection"

// Ajout de Skeleton dans les imports
import { Box, Typography, Skeleton, IconButton, Chip, CircularProgress, LinearProgress, ToggleButton, ToggleButtonGroup } from "@mui/material"
import { Rotate90DegreesCcw as RotateCcw, Rotate90DegreesCw as RotateCw } from "@mui/icons-material";

import BoxAlignToRight from "Features/layout/components/BoxAlignToRight"
import BoxFlexVStretch from "Features/layout/components/BoxFlexVStretch"
import IconButtonClose from "Features/layout/components/IconButtonClose"

import SelectorPdfPage from "./SelectorPdfPage"
import PdfImageEditor from "./PdfImageEditor"
import SectionPreviewBaseMaps from "./SectionPreviewBaseMaps"
import ButtonAddTempImage from "./ButtonAddTempImage"
import SectionRegenerateBaseMap from "./SectionRegenerateBaseMap"
import FieldTextV2 from "Features/form/components/FieldTextV2"
import SectionPdfVectors from "Features/pdfVectors/components/SectionPdfVectors"
import LayerPdfVectorsPreview from "Features/pdfVectors/components/LayerPdfVectorsPreview"


export default function PageBaseMapCreator({ onClose }) {
    const dispatch = useDispatch();

    // data
    const { pdfFile } = useSelector((s) => s.baseMapCreator);
    const pageNumber = useSelector(s => s.baseMapCreator.pageNumber);
    const rotate = useSelector(s => s.baseMapCreator.rotate);
    const blueprintScale = useSelector(s => s.baseMapCreator.blueprintScale);
    const creating = useSelector(s => s.baseMapCreator.creating);
    const orientation = useSelector(s => s.baseMapCreator.orientation);
    const listingId = useSelector(s => s.mapEditor.selectedBaseMapsListingId);
    const projectBaseMapListings = useProjectBaseMapListings();
    const isVerticalListing = Boolean(
        projectBaseMapListings?.find((l) => l.id === listingId)?.verticalBaseMaps
    );
    // "Régénérer depuis le PDF": single stored page, crop pre-filled,
    // rotation / scale locked, no temp images.
    const regenerate = useSelector(s => s.baseMapCreator.regenerate);
    const isRegenerate = Boolean(regenerate);

    // state
    const { pdfDocument, error: pdfError, progress: pdfProgress } = usePdfDocument(pdfFile);
    const { thumbnails, error } = usePdfThumbnails(pdfDocument, pageNumber);

    // `rotate` is the ABSOLUTE rotation handed to pdfjs (createdFrom.rotation
    // convention, shared with the detail / folio renders). It must start at
    // the page's intrinsic /Rotate — not 0 — otherwise a landscape page
    // stored with /Rotate 90 shows up turned versus the RESOURCES viewer and
    // the thumbnails. Regenerate mode already carries the stored absolute
    // rotation, so the intrinsic value is not applied there.
    const intrinsicRotation = usePdfPageIntrinsicRotation(pdfDocument, pageNumber);
    const rotateResolved = isRegenerate || intrinsicRotation != null;
    useEffect(() => {
        if (isRegenerate || intrinsicRotation == null) return;
        dispatch(setRotate(intrinsicRotation));
    }, [pdfDocument, pageNumber, intrinsicRotation, isRegenerate]);

    const { imageUrl, isUpgrading } = usePdfPageImageUrl(
        pdfDocument,
        pageNumber,
        rotateResolved ? rotate : null
    );
    const sourceKey = `${pageNumber}_${rotate}`;

    // Vectors of the page (Features/pdfVectors): read once the page image
    // is on screen, filtered live from the « Vecteurs » mode of the left
    // column (what is taken from the PDF: the page, then its lines). Not in
    // regenerate mode: the stored filters are replayed by the service.
    const leftTab = useSelector(s => s.baseMapCreator.leftTab);
    const isVectorsTab = !isRegenerate && leftTab === "VECTORS";
    const vectorsEnabled = useSelector(s => s.baseMapCreator.vectorsEnabled);
    const vectorPreviewImageOpacity = useSelector(s => s.baseMapCreator.vectorPreviewImageOpacity);
    const vectorSelection = usePdfVectorSelection(
        !isRegenerate && rotateResolved && imageUrl ? pdfDocument : null
    );
    const showVectorsPreview = isVectorsTab && Boolean(vectorSelection.kept);
    const vectorCount = vectorSelection.vectors?.paths.length ?? 0;

    // Use the page thumbnail (200 px JPEG, generated for the left panel) as
    // an immediate fallback while the editor-quality render (36 → 72 DPI) is
    // still in flight. Avoids the long gray-Skeleton gap on heavy vector PDFs.
    const pageThumbnailUrl = thumbnails[pageNumber - 1]?.imageUrl ?? null;
    const displayImageUrl = imageUrl ?? pageThumbnailUrl;
    const isThumbnailFallback = !imageUrl && Boolean(pageThumbnailUrl);

    const isParsingPdf = Boolean(pdfFile) && !pdfDocument && !pdfError;
    const isPreparingPage = Boolean(pdfDocument) && !displayImageUrl && !pdfError;
    const pdfProgressPct =
        pdfProgress && pdfProgress.total > 0
            ? Math.min(100, Math.round((pdfProgress.loaded / pdfProgress.total) * 100))
            : null;


    // A "coupes & élévations" listing defaults the toggle to VERTICAL.
    useEffect(() => {
        if (isVerticalListing) dispatch(setOrientation("VERTICAL"));
    }, [isVerticalListing]);

    // helpers
    const label = isRegenerate
        ? `Régénérer « ${regenerate.baseMapName} »${pdfFile ? ` — ${pdfFile.name}` : ""}`
        : pdfFile ? pdfFile.name : "Selectionner un fichier PDF";

    // handlers
    function handlePageChange(pageNumber) {
        dispatch(setPageNumber(pageNumber));
    }

    async function handleRotate({ counter }) {
        dispatch(setRotate(rotate + (counter ? -90 : 90)));
    }

    useEffect(() => {
        return () => {
            dispatch(setRotate(0));
            dispatch(setPageNumber(1));
            //dispatch(setPdfFile(null));
            dispatch(setTempBaseMaps([]));
            dispatch(setBlueprintScale(""));
            dispatch(setBaseMapName(""));
            dispatch(setOrientation("HORIZONTAL"));
            dispatch(setOneBaseMapPerPage(false));
            dispatch(setCreating(false));
            dispatch(resetPdfVectors());
        }
    }, [])

    return (
        <BoxFlexVStretch sx={{ width: 1 }}>
            <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", p: 0.5 }}>
                <Typography variant="h6">{label}</Typography>
                <IconButtonClose onClose={onClose} disabled={creating} />
            </Box>


            <BoxFlexVStretch>
                <Box sx={{ display: "flex", width: 1, height: 1 }}>
                    {/* Colonne de gauche : Miniatures (une seule page en régénération) */}
                    {!isRegenerate && (
                        <Box sx={{
                            minWidth: 0, flexShrink: 0,
                            // same width in both modes: the centre does not jump
                            width: 300,
                            display: "flex", flexDirection: "column",
                            borderRight: theme => `1px solid ${theme.palette.divider}`,
                        }}>
                            {/* Pages / Vecteurs */}
                            <ToggleButtonGroup
                                exclusive
                                fullWidth
                                size="small"
                                value={leftTab}
                                onChange={(_e, value) => { if (value) dispatch(setCreatorLeftTab(value)); }}
                                sx={{ p: 0.5, flexShrink: 0 }}
                            >
                                <ToggleButton value="PAGES" sx={{ textTransform: "none", py: 0.25 }}>
                                    Pages
                                </ToggleButton>
                                <ToggleButton
                                    value="VECTORS"
                                    sx={{
                                        textTransform: "none", py: 0.25, whiteSpace: "nowrap", gap: 0.75,
                                        ...(vectorsEnabled ? { fontWeight: "bold" } : {}),
                                    }}
                                >
                                    Vecteurs
                                    {/* number of vectors detected on the page */}
                                    {vectorCount > 0 && (
                                        <Chip
                                            label={vectorCount.toLocaleString("fr-FR")}
                                            size="small"
                                            color="secondary"
                                            sx={{ height: 20, fontSize: "0.75rem", fontWeight: "bold", cursor: "pointer" }}
                                        />
                                    )}
                                </ToggleButton>
                            </ToggleButtonGroup>
                            {/* thumbnails kept mounted (scroll position) */}
                            <Box sx={{
                                flex: 1, minHeight: 0, overflow: "auto",
                                display: isVectorsTab ? "none" : "block",
                            }}>
                                <SelectorPdfPage pageNumber={pageNumber} thumbnails={thumbnails} onPageNumberChange={handlePageChange} />
                            </Box>
                            {isVectorsTab && (
                                <SectionPdfVectors selection={vectorSelection} />
                            )}
                        </Box>
                    )}

                    {/* Zone centrale : Editeur ou Skeleton */}
                    <Box sx={{
                        flex: 1, minWidth: 0, minHeight: 0,
                        display: "flex", flexDirection: "column",
                        position: "relative",
                    }}>

                        {/* Indicateur d'upgrade — toujours monté pour ne pas
                            déclencher de reflow dans le conteneur mesuré par
                            PdfImageEditor. Visibilité pilotée par opacity. */}
                        <Chip
                            icon={<CircularProgress size={14} />}
                            label="Amélioration de la qualité…"
                            size="small"
                            sx={{
                                position: "absolute",
                                top: 56,
                                right: 8,
                                zIndex: 3,
                                bgcolor: "rgba(255,255,255,0.92)",
                                opacity: displayImageUrl && (isUpgrading || isThumbnailFallback) ? 1 : 0,
                                pointerEvents: displayImageUrl && (isUpgrading || isThumbnailFallback) ? "auto" : "none",
                                transition: "opacity 150ms ease",
                            }}
                        />

                        <Box sx={{
                            p: 0.5,
                            bgcolor: "white",
                            visibility: imageUrl ? "visible" : "hidden",
                            display: "flex",
                            alignItems: "center",
                            gap: 1,
                        }}>
                            <IconButton onClick={() => handleRotate({ counter: false })} disabled={isRegenerate}>
                                <RotateCw />
                            </IconButton>
                            <IconButton onClick={() => handleRotate({ counter: true })} disabled={isRegenerate}>
                                <RotateCcw />
                            </IconButton>
                            <Box sx={{
                                width: 140, minWidth: 140, display: "flex", alignItems: "center",
                                // scale locked in regenerate mode (meterByPx follows the dpi)
                                ...(isRegenerate ? { pointerEvents: "none", opacity: 0.6 } : {}),
                            }}>
                                <FieldTextV2
                                    value={blueprintScale}
                                    onChange={(value) => { if (!isRegenerate) dispatch(setBlueprintScale(value)); }}
                                    label="Echelle"
                                    options={{
                                        showLabel: true,
                                        fullWidth: true,
                                        showAsLabelAndValue: true,
                                        startAdornment: "1 :",
                                    }}
                                />
                            </Box>
                            {!isRegenerate && (
                                <ToggleButtonGroup
                                    exclusive
                                    size="small"
                                    value={orientation}
                                    onChange={(_e, value) => { if (value) dispatch(setOrientation(value)); }}
                                    sx={{ flexShrink: 0 }}
                                >
                                    <ToggleButton value="HORIZONTAL" sx={{ textTransform: "none", px: 1 }}>
                                        Horiz.
                                    </ToggleButton>
                                    <ToggleButton value="VERTICAL" sx={{ textTransform: "none", px: 1 }}>
                                        Vert.
                                    </ToggleButton>
                                </ToggleButtonGroup>
                            )}
                            {!isRegenerate && (
                                <ButtonAddTempImage pdfFile={pdfFile} pdfDocument={pdfDocument} blueprintScale={blueprintScale} vectorSelection={vectorSelection} />
                            )}
                        </Box>

                        <Box sx={{
                            display: "flex", flexGrow: 1, flexDirection: "column",
                            minHeight: 0,
                            position: "relative",
                        }}>
                            {displayImageUrl ? (
                                <PdfImageEditor
                                    imageUrl={displayImageUrl}
                                    sourceKey={isRegenerate ? `regen_${regenerate.baseMapId}_${sourceKey}` : sourceKey}
                                    initialBboxInRatio={isRegenerate ? regenerate.createdFrom?.bboxInRatio ?? undefined : undefined}
                                    imageOpacity={showVectorsPreview ? vectorPreviewImageOpacity / 100 : 1}
                                    renderOverlay={showVectorsPreview
                                        ? ({ width, height }) => (
                                            <LayerPdfVectorsPreview
                                                kept={vectorSelection.kept}
                                                pageSize={vectorSelection.vectors.pageSize}
                                                width={width}
                                                height={height}
                                            />
                                        )
                                        : undefined}
                                />
                            ) : (
                                <Box sx={{
                                    width: "100%", height: "100%", p: 4, boxSizing: "border-box",
                                    position: "relative",
                                }}>
                                    <Skeleton
                                        variant="rectangular"
                                        width="100%"
                                        height="100%"
                                        animation="wave"
                                        sx={{ borderRadius: 1 }}
                                    />
                                    {(isParsingPdf || isPreparingPage) && (
                                        <Box sx={{
                                            position: "absolute",
                                            inset: 0,
                                            display: "flex",
                                            flexDirection: "column",
                                            alignItems: "center",
                                            justifyContent: "center",
                                            gap: 1.5,
                                            color: "text.secondary",
                                        }}>
                                            <CircularProgress size={32} />
                                            <Typography variant="body2">
                                                {isParsingPdf
                                                    ? `Chargement du PDF…${pdfProgressPct !== null ? ` ${pdfProgressPct}%` : ""}`
                                                    : `Rendu de la page ${pageNumber}…`}
                                            </Typography>
                                            {isParsingPdf && pdfProgressPct !== null && (
                                                <Box sx={{ width: 220 }}>
                                                    <LinearProgress
                                                        variant="determinate"
                                                        value={pdfProgressPct}
                                                    />
                                                </Box>
                                            )}
                                        </Box>
                                    )}
                                    {pdfError && (
                                        <Box sx={{
                                            position: "absolute",
                                            inset: 0,
                                            display: "flex",
                                            flexDirection: "column",
                                            alignItems: "center",
                                            justifyContent: "center",
                                            gap: 1,
                                            px: 4,
                                            textAlign: "center",
                                            color: "error.main",
                                        }}>
                                            <Typography variant="body2">
                                                Erreur de chargement du PDF
                                            </Typography>
                                            <Typography variant="caption">
                                                Conseil : rechargez la page en vidant le cache du navigateur
                                                (Windows : Ctrl + F5, ou Ctrl + Maj + R).
                                            </Typography>
                                        </Box>
                                    )}
                                </Box>
                            )}
                        </Box>



                    </Box>

                    {/* Colonne de droite : Aperçus (le panneau gère son propre scroll) */}
                    <Box sx={{
                        minWidth: 0,
                        width: 300,
                        display: "flex", flexDirection: "column",
                        borderTop: theme => `1px solid ${theme.palette.divider}`,
                        borderLeft: theme => `1px solid ${theme.palette.divider}`,
                    }}>
                        {isRegenerate ? (
                            <SectionRegenerateBaseMap pdfDocument={pdfDocument} />
                        ) : (
                            <SectionPreviewBaseMaps pdfDocument={pdfDocument} pdfFile={pdfFile} />
                        )}
                    </Box>
                </Box>



            </BoxFlexVStretch>



        </BoxFlexVStretch>
    )
}