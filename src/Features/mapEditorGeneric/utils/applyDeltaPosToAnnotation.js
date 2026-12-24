import slideProfileLineAlongGuide from "Features/elevation/utils/slideProfileLineAlongGuide";
import { CUT_AXIS_OVERSHOOT } from "Features/annotations/utils/revolutionAxisGlyph";
import {
    getImageAnchorPoint,
    getImagePinnedBbox,
    isImageDetached,
} from "Features/imageAnnotations/utils/imageConnector";
import getRectangleSizeLocks from "Features/rectangles/utils/getRectangleSizeLocks";
import resizeRectangleBbox from "Features/rectangles/utils/resizeRectangleBbox";
import {
    getRectangleCenter,
    rotatePointAround,
} from "Features/rectangles/utils/getRectangleCorners";

// Fold an angle into (-180, 180].
const normalizeDeg = (deg) => {
    let d = ((deg % 360) + 360) % 360;
    if (d > 180) d -= 360;
    return d;
};

/**
 * Apply a delta position to an annotation, returning a new annotation object
 * with transformed geometry. Pure function, no React dependencies.
 *
 * Handles all annotation types: MARKER, POINT, LABEL, POLYLINE, POLYGON, STRIP, IMAGE, RECTANGLE
 * Handles partTypes: MOVE (default), TARGET, LABEL_BOX, ROTATE, RESIZE_*,
 * PROFILE_LINE_MOVE::<index> (slide ONE profileLine along its cut axis),
 * REVOLUTION_RIM::<0|1> (axis radius + orientation, centre fixed),
 * REVOLUTION_ANGLE::<START|END> (axis partial-revolution sector bounds)
 *
 * @param {Object} annotation - The annotation to transform
 * @param {Object} deltaPos - { x, y } delta to apply
 * @param {string|null} partType - e.g. "TARGET", "LABEL_BOX", "RESIZE_SE", "ROTATE", or null for move
 * @param {Object} [wrapperBbox] - Optional bbox for wrapper resize/rotate on point-based types { x, y, width, height }
 * @returns {Object} A new annotation object with transformed coordinates
 */
export default function applyDeltaPosToAnnotation(annotation, deltaPos, partType, wrapperBbox) {
    if (!deltaPos || !annotation) return annotation;

    const _annotation = { ...annotation };

    // IMAGE — resize avec aspect ratio contraint
    if (_annotation.type === "IMAGE") {
        const currentBBox = _annotation.bbox || { x: 0, y: 0, width: 100, height: 100 };
        const currentRotation = _annotation.rotation || 0;
        _annotation.targetPoint = getImageAnchorPoint(annotation);
        // Pinned photo (not dragged away from its numbered badge): its
        // top-left corner follows the anchor through every edit.
        const pinned = !isImageDetached(annotation);

        // BADGE (the numbered badge): the anchor AND the photo move.
        if (partType === "BADGE") {
            _annotation.targetPoint = {
                x: _annotation.targetPoint.x + deltaPos.x,
                y: _annotation.targetPoint.y + deltaPos.y,
            };
            _annotation.bbox = {
                ...currentBBox,
                x: currentBBox.x + deltaPos.x,
                y: currentBBox.y + deltaPos.y,
            };
        }
        // TARGET (connector dot, shown where no badge is): the anchor alone.
        else if (partType === "TARGET") {
            _annotation.targetPoint = {
                x: _annotation.targetPoint.x + deltaPos.x,
                y: _annotation.targetPoint.y + deltaPos.y,
            };
        }
        else if (partType === "ROTATE") {
            _annotation.rotation = (currentRotation + deltaPos.x) % 360;
        }

        else if (partType && partType.startsWith("RESIZE_")) {
            // « Objet 2D » (template flag): fixed size, never resized.
            if (_annotation.isObject2D) return _annotation;

            const handle = partType.replace("RESIZE_", "");
            const aspectRatio = currentBBox.width / currentBBox.height;

            let nx = currentBBox.x;
            let ny = currentBBox.y;
            let nw = currentBBox.width;
            let nh = currentBBox.height;

            if (handle === "SE") {
                nw = currentBBox.width + deltaPos.x;
                nh = nw / aspectRatio;
            }
            else if (handle === "SW") {
                nw = currentBBox.width - deltaPos.x;
                nh = nw / aspectRatio;
                nx = currentBBox.x + (currentBBox.width - nw);
            }
            else if (handle === "NE") {
                nw = currentBBox.width + deltaPos.x;
                nh = nw / aspectRatio;
                ny = currentBBox.y + (currentBBox.height - nh);
            }
            else if (handle === "NW") {
                nw = currentBBox.width - deltaPos.x;
                nh = nw / aspectRatio;
                nx = currentBBox.x + (currentBBox.width - nw);
                ny = currentBBox.y + (currentBBox.height - nh);
            }

            if (nw < 20) {
                nw = 20;
                nh = nw / aspectRatio;
                if (handle.includes("W")) nx = currentBBox.x + (currentBBox.width - 20);
                if (handle.includes("N")) ny = currentBBox.y + (currentBBox.height - (20 / aspectRatio));
            }

            _annotation.bbox = { x: nx, y: ny, width: nw, height: nh };
        }

        // MOVE (photo body): the photo leaves its badge, which stays put —
        // a link line then joins them (`hasConnector`).
        else {
            _annotation.bbox = {
                ...currentBBox,
                x: currentBBox.x + deltaPos.x,
                y: currentBBox.y + deltaPos.y
            };
            if (!_annotation.isObject2D) _annotation.hasConnector = true;
        }

        // Resize / rotation of a pinned photo: the corner stays on the badge.
        if (pinned && (partType === "ROTATE" || partType?.startsWith("RESIZE_"))) {
            _annotation.bbox = getImagePinnedBbox(_annotation);
        }
    }

    // RECTANGLE — resize libre par dimension (pas d'aspect ratio)
    // Les dimensions contraintes par le template sont ignorées (verrouillées par le template)
    if (_annotation.type === "RECTANGLE") {
        const currentBBox = _annotation.bbox || { x: 0, y: 0, width: 100, height: 100 };
        const currentRotation = _annotation.rotation || 0;

        // Dimensions locked by the template (per-dimension padlocks)
        const { lockedWidth, lockedHeight } = getRectangleSizeLocks(
            _annotation.annotationTemplateProps
        );

        if (partType === "ROTATE") {
            _annotation.rotation = (currentRotation + deltaPos.x) % 360;
            // « Tourner » (pivot = wrapperBbox centre, same rule as the
            // OBJECT_3D branch below): the bbox centre orbits the pivot. The
            // node's own rotation handle passes no wrapperBbox and turns
            // about the bbox centre only.
            if (wrapperBbox) {
                const center = rotatePointAround(
                    getRectangleCenter(currentBBox),
                    {
                        x: wrapperBbox.x + wrapperBbox.width / 2,
                        y: wrapperBbox.y + wrapperBbox.height / 2,
                    },
                    deltaPos.x
                );
                _annotation.bbox = {
                    ...currentBBox,
                    x: center.x - currentBBox.width / 2,
                    y: center.y - currentBBox.height / 2,
                };
            }
        }

        else if (partType && partType.startsWith("RESIZE_")) {
            // The delta is read in the rectangle's own frame, the opposite
            // corner stays put, a locked dimension ignores it (same helper
            // as the commit in MainMapEditorV3).
            _annotation.bbox = resizeRectangleBbox({
                bbox: currentBBox,
                rotation: currentRotation,
                handle: partType.replace("RESIZE_", ""),
                deltaPos,
                lockedWidth,
                lockedHeight,
            });
        }

        else {
            _annotation.bbox = {
                ...currentBBox,
                x: currentBBox.x + deltaPos.x,
                y: currentBBox.y + deltaPos.y
            };
        }
    }

    // OBJECT_3D — move + rotate only (no resize per spec)
    // BLOCK_INSTANCE (Features/blocks): same bbox + rotation model (zero-size
    // anchor bbox).
    if (_annotation.type === "OBJECT_3D" || _annotation.type === "BLOCK_INSTANCE") {
        const currentBBox = _annotation.bbox || { x: 0, y: 0, width: 100, height: 100 };
        const currentRotation = _annotation.rotation || 0;

        if (partType === "ROTATE") {
            _annotation.rotation = (currentRotation + deltaPos.x) % 360;
            // « Tourner » (pivot = wrapperBbox centre, same formula as the
            // point-based ROTATE of applyWrapperTransformToPoints): the bbox
            // centre orbits the pivot. The legacy rotation handle passes no
            // wrapperBbox and turns about the bbox centre only.
            if (wrapperBbox) {
                const px = wrapperBbox.x + wrapperBbox.width / 2;
                const py = wrapperBbox.y + wrapperBbox.height / 2;
                const rad = (deltaPos.x * Math.PI) / 180;
                const cos = Math.cos(rad);
                const sin = Math.sin(rad);
                const dx = currentBBox.x + currentBBox.width / 2 - px;
                const dy = currentBBox.y + currentBBox.height / 2 - py;
                _annotation.bbox = {
                    ...currentBBox,
                    x: px + dx * cos - dy * sin - currentBBox.width / 2,
                    y: py + dx * sin + dy * cos - currentBBox.height / 2,
                };
            }
        } else {
            _annotation.bbox = {
                ...currentBBox,
                x: currentBBox.x + deltaPos.x,
                y: currentBBox.y + deltaPos.y,
            };
        }
    }

    // REVOLUTION_AXIS handles — the centre stays put; only the derived scalars
    // move, so the whole node (both half-discs, the diameter, the handles)
    // re-renders as a block from a single source of truth.
    //
    // Pixel space is y-DOWN while `directionDeg` and the sector angles live in
    // the plan LOCAL metre frame (y up) — hence the atan2(-dy, dx).
    // A DISC shares the handles (no directionDeg → theta = 0, no ROTATE
    // handle is ever rendered for it).
    if (
        (_annotation.type === "REVOLUTION_AXIS" ||
            _annotation.type === "DISC") &&
        (partType?.startsWith("REVOLUTION_RIM::") ||
            partType?.startsWith("REVOLUTION_ANGLE::"))
    ) {
        // Everything below is relative to the centre (which never moves).
        const meterByPx = _annotation._planMeterByPx;
        const radiusM = Number(_annotation.radiusM) || 0;
        const radiusPx =
            Number.isFinite(meterByPx) && meterByPx > 0 ? radiusM / meterByPx : 0;
        const theta = ((Number(_annotation.directionDeg) || 0) * Math.PI) / 180;

        if (partType.startsWith("REVOLUTION_RIM::")) {
            // Two handle pairs along the diameter (index 1 = the antipode,
            // i.e. index 0 mirrored):
            //   ROTATE<0|1> — ends of the blue cut axis (overshooting the
            //     circle by CUT_AXIS_OVERSHOOT): ROTATES the axis, radius kept;
            //   <0|1>       — diameter ends on the circle: sets the RADIUS,
            //     direction kept (the drag is projected on the diameter).
            const which = partType.split("::")[1];
            const isRotate = which.startsWith("ROTATE");
            const sign = which.endsWith("1") ? -1 : 1;
            const reachPx = (isRotate ? CUT_AXIS_OVERSHOOT : 1) * radiusPx;
            const ux = sign * Math.cos(theta);
            const uy = -sign * Math.sin(theta);
            const vx = reachPx * ux + deltaPos.x;
            const vy = reachPx * uy + deltaPos.y;
            if (isRotate) {
                if (Math.hypot(vx, vy) > 0) {
                    // Normalized to (-180, 180] so repeated drags can't drift
                    // the stored value out of range.
                    _annotation.directionDeg = normalizeDeg(
                        (Math.atan2(-vy, vx) * 180) / Math.PI -
                            (sign < 0 ? 180 : 0)
                    );
                }
            } else {
                const nextRadiusPx = vx * ux + vy * uy;
                if (
                    nextRadiusPx > 0 &&
                    Number.isFinite(meterByPx) &&
                    meterByPx > 0
                ) {
                    _annotation.radiusM = nextRadiusPx * meterByPx;
                }
            }
        } else {
            // Sector end of a partial revolution: the handle sets that bound
            // AND the radius.
            const which = partType.split("::")[1];
            const key =
                which === "START"
                    ? "revolutionAngleStartDeg"
                    : "revolutionAngleEndDeg";
            const cur = ((Number(_annotation[key]) || 0) * Math.PI) / 180;
            const vx = radiusPx * Math.cos(cur) + deltaPos.x;
            const vy = -radiusPx * Math.sin(cur) + deltaPos.y;
            const nextRadiusPx = Math.hypot(vx, vy);
            if (nextRadiusPx > 0) {
                _annotation[key] = normalizeDeg(
                    (Math.atan2(-vy, vx) * 180) / Math.PI
                );
                if (Number.isFinite(meterByPx) && meterByPx > 0) {
                    _annotation.radiusM = nextRadiusPx * meterByPx;
                }
            }
        }
        return _annotation;
    }

    // DETAIL — single point (the arrow tip) + arrowAngle scalar.
    // ROTATE: deltaPos.x carries the rotation delta in degrees around the tip
    // (see the DETAIL rotationContext in InteractionLayer); the point never
    // moves — the bubble orbits it.
    if (_annotation.type === "DETAIL") {
        if (partType === "ROTATE") {
            _annotation.arrowAngle = normalizeDeg(
                (_annotation.arrowAngle ?? 0) + deltaPos.x
            );
        } else {
            _annotation.point = {
                x: _annotation.point.x + deltaPos.x,
                y: _annotation.point.y + deltaPos.y,
            };
        }
        return _annotation;
    }

    // MARKER / POINT / DISC / revolution axis + placement (single-point annotations)
    if (
        _annotation.type === "MARKER" ||
        _annotation.type === "POINT" ||
        _annotation.type === "DISC" ||
        _annotation.type === "REVOLUTION_AXIS" ||
        _annotation.type === "REVOLUTION_AXIS_PLACEMENT"
    ) {
        _annotation.point = {
            x: _annotation.point.x + deltaPos.x,
            y: _annotation.point.y + deltaPos.y
        };
    }

    // LABEL / FREE_TEXT (same targetPoint + labelPoint storage). FREE_TEXT
    // without connector: the box drag also carries the (hidden, coincident)
    // targetPoint so enabling the connector later anchors at the box, not at
    // the original placement click.
    // TABLE: same storage, never a connector — both points always ride.
    if (
        _annotation.type === "LABEL" ||
        _annotation.type === "FREE_TEXT" ||
        _annotation.type === "TABLE"
    ) {
        const moveBothOnBox =
            _annotation.type === "TABLE" ||
            (_annotation.type === "FREE_TEXT" && !_annotation.hasConnector);
        if (partType === 'LABEL_BOX' && moveBothOnBox) {
            _annotation.targetPoint = {
                x: _annotation.targetPoint.x + deltaPos.x,
                y: _annotation.targetPoint.y + deltaPos.y
            };
            _annotation.labelPoint = {
                x: _annotation.labelPoint.x + deltaPos.x,
                y: _annotation.labelPoint.y + deltaPos.y
            };
        }
        else if (partType === 'TARGET') {
            _annotation.targetPoint = {
                x: _annotation.targetPoint.x + deltaPos.x,
                y: _annotation.targetPoint.y + deltaPos.y
            };
        }
        else if (partType === 'LABEL_BOX') {
            _annotation.labelPoint = {
                x: _annotation.labelPoint.x + deltaPos.x,
                y: _annotation.labelPoint.y + deltaPos.y
            };
        }
        else {
            _annotation.targetPoint = {
                x: _annotation.targetPoint.x + deltaPos.x,
                y: _annotation.targetPoint.y + deltaPos.y
            };
            _annotation.labelPoint = {
                x: _annotation.labelPoint.x + deltaPos.x,
                y: _annotation.labelPoint.y + deltaPos.y
            };
            // Pinned leader elbow (VARIABLE stub mode) rides the whole move;
            // TARGET / LABEL_BOX drags leave it where it is.
            if (_annotation.elbowPoint) {
                _annotation.elbowPoint = {
                    x: _annotation.elbowPoint.x + deltaPos.x,
                    y: _annotation.elbowPoint.y + deltaPos.y
                };
            }
        }
    }

    // POLYLINE / POLYGON / STRIP / COTE / RULER / LINEAR_LAYOUT / BASE_MAP_LINK
    if (
        _annotation.type === "POLYLINE" ||
        _annotation.type === "POLYGON" ||
        _annotation.type === "STRIP" ||
        _annotation.type === "COTE" ||
        _annotation.type === "RULER" ||
        _annotation.type === "LINEAR_LAYOUT" ||
        _annotation.type === "BASE_MAP_LINK"
    ) {

        // PROFILE_LINE_MOVE::<index> — slide ONE profileLine ALONG the guide
        // polyline (its crossing follows the contour) while staying NORMAL to
        // the guide's local tangent; the rest of the annotation stays put.
        if (typeof partType === "string" && partType.startsWith("PROFILE_LINE_MOVE::")) {
            const idx = Number(partType.split("::")[1]);
            const line = _annotation.profileLines?.[idx];
            const newPositions = line
                ? slideProfileLineAlongGuide({
                    guidePoints: _annotation.points,
                    closeLine: !!_annotation.closeLine,
                    profilePoints: line.points,
                    deltaPos,
                })
                : null;
            if (newPositions) {
                _annotation.profileLines = _annotation.profileLines.map((l, i) =>
                    i === idx
                        ? {
                            ...l,
                            points: (l.points || []).map((pt, pi) =>
                                newPositions[pi]
                                    ? { ...pt, x: newPositions[pi].x, y: newPositions[pi].y }
                                    : pt
                            ),
                        }
                        : l
                );
            }
            return _annotation;
        }

        const transformPoints = (points) => {
            if (!points) return points;

            // RESIZE with wrapper bbox
            if (partType?.startsWith("RESIZE_") && wrapperBbox) {
                const handle = partType.replace("RESIZE_", "");
                const { x: bx, y: by, width: bw, height: bh } = wrapperBbox;

                let anchorX, anchorY;
                if (handle === "SE") { anchorX = bx; anchorY = by; }
                else if (handle === "SW") { anchorX = bx + bw; anchorY = by; }
                else if (handle === "NE") { anchorX = bx; anchorY = by + bh; }
                else if (handle === "NW") { anchorX = bx + bw; anchorY = by + bh; }
                else return points;

                let newW = bw, newH = bh;
                if (handle === "SE") { newW = bw + deltaPos.x; newH = bh + deltaPos.y; }
                else if (handle === "SW") { newW = bw - deltaPos.x; newH = bh + deltaPos.y; }
                else if (handle === "NE") { newW = bw + deltaPos.x; newH = bh - deltaPos.y; }
                else if (handle === "NW") { newW = bw - deltaPos.x; newH = bh - deltaPos.y; }

                if (Math.abs(newW) < 20) newW = 20 * Math.sign(newW || 1);
                if (Math.abs(newH) < 20) newH = 20 * Math.sign(newH || 1);

                const scaleX = bw > 0 ? newW / bw : 1;
                const scaleY = bh > 0 ? newH / bh : 1;

                return points.map(pt => ({
                    ...pt,
                    x: anchorX + (pt.x - anchorX) * scaleX,
                    y: anchorY + (pt.y - anchorY) * scaleY,
                }));
            }

            // ROTATE with wrapper bbox
            if (partType === "ROTATE" && wrapperBbox) {
                const { x: bx, y: by, width: bw, height: bh } = wrapperBbox;
                const centerX = bx + bw / 2;
                const centerY = by + bh / 2;
                const angleDeg = deltaPos.x;
                const angleRad = (angleDeg * Math.PI) / 180;
                const cos = Math.cos(angleRad);
                const sin = Math.sin(angleRad);

                return points.map(pt => {
                    const dx = pt.x - centerX;
                    const dy = pt.y - centerY;
                    return {
                        ...pt,
                        x: centerX + dx * cos - dy * sin,
                        y: centerY + dx * sin + dy * cos,
                    };
                });
            }

            // MOVE (default)
            return points.map(pt => ({
                ...pt,
                x: pt.x + deltaPos.x,
                y: pt.y + deltaPos.y,
            }));
        };

        _annotation.points = transformPoints(_annotation.points);

        if (_annotation.cuts) {
            _annotation.cuts = _annotation.cuts.map(cut => ({
                ...cut,
                points: transformPoints(cut.points),
            }));
        }

        if (_annotation.innerPoints) {
            _annotation.innerPoints = transformPoints(_annotation.innerPoints);
        }

        if (_annotation.guideLines) {
            _annotation.guideLines = _annotation.guideLines.map(line => ({
                ...line,
                points: transformPoints(line.points),
            }));
        }

        if (_annotation.isoHeightLines) {
            _annotation.isoHeightLines = _annotation.isoHeightLines.map(line => ({
                ...line,
                points: transformPoints(line.points),
            }));
        }

        if (_annotation.profileLines) {
            _annotation.profileLines = _annotation.profileLines.map(line => ({
                ...line,
                points: transformPoints(line.points),
            }));
        }

        if (_annotation.layoutLines) {
            _annotation.layoutLines = _annotation.layoutLines.map(line => ({
                ...line,
                points: transformPoints(line.points),
            }));
        }

        if (_annotation.heightCuts) {
            _annotation.heightCuts = _annotation.heightCuts.map(line => ({
                ...line,
                points: transformPoints(line.points),
            }));
        }

        if (_annotation.heightCutFaces) {
            _annotation.heightCutFaces = _annotation.heightCutFaces.map(line => ({
                ...line,
                points: transformPoints(line.points),
            }));
        }

        if (_annotation.innerLineFaces) {
            _annotation.innerLineFaces = _annotation.innerLineFaces.map(line => ({
                ...line,
                points: transformPoints(line.points),
            }));
        }
    }

    return _annotation;
}
