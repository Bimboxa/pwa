import React, { memo, useMemo } from "react";
import { darken } from "@mui/material/styles";

import { usePxSizingMode } from "../hooks/usePxSizing";
import getCotePageScale from "Features/annotations/utils/getCotePageScale";
import getAnnotationTerminationConfig from "Features/annotations/utils/getAnnotationTerminationConfig";
import { getPointCornerRadius, isSquarePointVariant } from "Features/annotations/constants/pointVariants";
import getAnnotationSvgIcon, { SVG_ICON_SIZE_RATIO } from "Features/annotations/utils/getAnnotationSvgIcon";
import getTerminationGeometry from "Features/geometry/utils/getTerminationGeometry";
import { DEFAULT_TERMINATION_ANGLE } from "Features/geometry/utils/getTerminationAngleByPointId";

function NodePointStatic({
    annotation,
    annotationOverride, // Pour le drag (transient)
    selected,
    hovered,
    dragged,
    baseMapMeterByPx, // Indispensable pour la conversion CM -> PX
    containerK = 1,   // Échelle actuelle du conteneur (Zoom)
}) {
    // 1. Fusion pour l'affichage temporaire (Drag)
    // annotationOverride contient les nouvelles coords lors du drag
    const mergedAnnotation = { ...annotation, ...annotationOverride };

    const {
        id,
        listingId,
        fillColor,
        fillOpacity,
        variant,
        size,
        sizeUnit
    } = mergedAnnotation;

    // 2. Gestion Robuste de la Position
    // Le Drag met souvent x/y à la racine, alors que le modèle DB a souvent point.x/point.y
    const currentX = mergedAnnotation.x ?? mergedAnnotation.point?.x ?? 0;
    const currentY = mergedAnnotation.y ?? mergedAnnotation.point?.y ?? 0;

    // 3. Calcul de la taille de base (Géométrie locale)
    const sizeInLocalUnits = useMemo(() => {
        // Cas CM : On veut une taille physique réelle sur le plan
        if (sizeUnit === "CM" && baseMapMeterByPx > 0) {
            const sizeInMeters = size / 100;
            return sizeInMeters / baseMapMeterByPx;
        }
        // Cas PX : On retourne la taille brute (ex: 20)
        // Elle sera interprétée visuellement grâce au scaleTransform
        return size;
    }, [size, sizeUnit, baseMapMeterByPx]);

    const isPagePx = usePxSizingMode() === "PAGE";
    const pagePtScale = getCotePageScale(mergedAnnotation);

    // 4. Transformation d'Échelle (Le cœur du fix taille)
    const scaleTransform = useMemo(() => {
        // Si unité physique (CM), le point doit grossir avec le zoom -> Pas de correction d'échelle (scale 1)
        if (sizeUnit === "CM") return "scale(1)";

        // Si unité écran (PX), on veut une taille fixe à l'écran, indépendante du zoom (noScale).
        // On annule les DEUX facteurs d'échelle : le zoom caméra (var(--map-zoom)) ET l'échelle
        // du conteneur (containerK), comme la zone de hit et tous les nœuds FIXED_IN_SCREEN.
        // "PAGE" px sizing (2D editor with « Vue impression » on): a PX size is
        // a page point of the print zone, it scales with the plan.
        if (isPagePx) return `scale(${pagePtScale})`;
        const k = containerK || 1;
        return `scale(calc(1 / (var(--map-zoom, 1) * ${k})))`;
    }, [sizeUnit, containerK, isPagePx, pagePtScale]);

    // 4b. Transformation d'échelle fixe pour la zone de hit (toujours fixe, quel que soit le sizeUnit)
    const hitZoneScaleTransform = useMemo(() => {
        const k = containerK || 1;
        return `scale(calc(1 / (var(--map-zoom, 1) * ${k})))`;
    }, [containerK]);

    // 5. Gestion des Couleurs
    const displayFillColor = useMemo(() => {
        if (hovered || selected) {
            try { return darken(fillColor, 0.2); } catch { return fillColor; }
        }
        return fillColor;
    }, [fillColor, hovered, selected]);

    const strokeColor = selected ? "#ffffff" : "rgba(255,255,255,0.6)";
    // Si la taille est fixe (PX), un stroke de 2px est bien.
    // Si la taille est scalée (CM), le stroke va aussi scaler, donc on le garde fin en base (1 ou moins)
    const strokeWidth = (sizeUnit === "CM") ? (selected ? 2 / containerK : 1 / containerK) : (selected ? 2 : 1);

    // 6. Data Attributes pour l'InteractionLayer
    // Ces attributs sont cruciaux pour que le 'hit detection' de la souris fonctionne pour le Drag
    const dataProps = {
        "data-node-id": id,
        "data-node-entity-id": mergedAnnotation.entityId,
        "data-node-listing-id": listingId,
        "data-node-type": "ANNOTATION",
        "data-annotation-type": "POINT",
        "data-interaction": "draggable"
    };

    // 7. Rayon / Demi-taille pour le dessin
    const halfSize = sizeInLocalUnits / 2;

    // 8. "Terminaison": end-support symbol instead of the dot — a bar at 90°
    // to the connected segment, pattern on the side away from the line.
    // `terminationAngle` is derived at read time (resolveSupportSymbols).
    const termination = getAnnotationTerminationConfig(mergedAnnotation);
    const terminationGeometry = useMemo(() => {
        if (!termination.enabled) return null;
        return getTerminationGeometry({
            size: sizeInLocalUnits,
            style: termination.style,
        });
    }, [termination.enabled, termination.style, sizeInLocalUnits]);
    const terminationAngleDeg =
        ((mergedAnnotation.terminationAngle ?? DEFAULT_TERMINATION_ANGLE) * 180) /
        Math.PI;
    // Bar / hatch widths follow the symbol size (screen px in PX, plan in CM).
    const terminationBarWidth = Math.max(sizeInLocalUnits * 0.12, 0.0001);

    // 9. « Contenu SVG »: pictogram centred in the circle / square (the shape
    // stays the background). Not drawn over a termination symbol.
    const svgIcon = terminationGeometry ? null : getAnnotationSvgIcon(mergedAnnotation);
    const svgIconSize = sizeInLocalUnits * SVG_ICON_SIZE_RATIO;

    return (
        <g
            transform={`translate(${currentX}, ${currentY})`}
            style={{
                cursor: dragged ? "grabbing" : "pointer",
                opacity: dragged ? 0.7 : 1,
                transition: "opacity 0.1s",
                // Important : ne pas mettre de transition sur transform pour éviter le lag du drag
            }}
            {...dataProps}
        >
            {/* Zone de hit invisible — taille fixe à l'écran quel que soit le zoom */}
            <g style={{ transform: hitZoneScaleTransform }}>
                <circle
                    r={12}
                    fill="transparent"
                    stroke="transparent"
                    strokeWidth={5}
                />
            </g>

            {/* GROUPE DE SCALE : Gère la taille visuelle (Fixe ou Physique) */}
            <g style={{ transform: scaleTransform }}>

                {/* Forme Visuelle */}
                {terminationGeometry ? (
                    <g
                        transform={`rotate(${terminationAngleDeg})`}
                        style={selected ? { filter: "drop-shadow(0px 2px 3px rgba(0,0,0,0.4))" } : {}}
                    >
                        <line
                            {...terminationGeometry.bar}
                            stroke={displayFillColor}
                            strokeOpacity={fillOpacity ?? 1}
                            strokeWidth={terminationBarWidth}
                            strokeLinecap="butt"
                        />
                        {terminationGeometry.lines.map((l, i) => (
                            <line
                                key={`termination-line-${i}`}
                                {...l}
                                stroke={displayFillColor}
                                strokeOpacity={fillOpacity ?? 1}
                                strokeWidth={terminationBarWidth / 3}
                                strokeLinecap="round"
                            />
                        ))}
                        {terminationGeometry.dots.map((d, i) => (
                            <circle
                                key={`termination-dot-${i}`}
                                {...d}
                                fill={displayFillColor}
                                fillOpacity={fillOpacity ?? 1}
                            />
                        ))}
                    </g>
                ) : isSquarePointVariant(variant) ? (
                    <rect
                        x={-halfSize}
                        y={-halfSize}
                        rx={getPointCornerRadius(variant, sizeInLocalUnits)}
                        width={sizeInLocalUnits}
                        height={sizeInLocalUnits}
                        fill={displayFillColor}
                        fillOpacity={fillOpacity ?? 1}
                        stroke={strokeColor}
                        strokeWidth={strokeWidth}
                        style={selected ? { filter: "drop-shadow(0px 2px 3px rgba(0,0,0,0.4))" } : {}}
                    />
                ) : (
                    <circle
                        cx={0}
                        cy={0}
                        r={halfSize}
                        fill={displayFillColor}
                        fillOpacity={fillOpacity ?? 1}
                        stroke={strokeColor}
                        strokeWidth={strokeWidth}
                        style={selected ? { filter: "drop-shadow(0px 2px 3px rgba(0,0,0,0.4))" } : {}}
                    />
                )}

                {svgIcon && svgIconSize > 0 && (
                    <image
                        href={svgIcon.dataUrl}
                        x={-svgIconSize / 2}
                        y={-svgIconSize / 2}
                        width={svgIconSize}
                        height={svgIconSize}
                        preserveAspectRatio="xMidYMid meet"
                        style={{ pointerEvents: "none" }}
                    />
                )}

                {/* Crosshair (Feedback visuel pendant le drag) */}
                {dragged && (
                    <g style={{ pointerEvents: "none", opacity: 0.8 }}>
                        <line x1={-halfSize * 1.5} y1={0} x2={halfSize * 1.5} y2={0} stroke="black" strokeWidth={1} />
                        <line x1={0} y1={-halfSize * 1.5} x2={0} y2={halfSize * 1.5} stroke="black" strokeWidth={1} />
                    </g>
                )}
            </g>
        </g>
    );
}

export default memo(NodePointStatic);
