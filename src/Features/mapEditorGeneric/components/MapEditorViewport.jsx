// components/MapEditorViewport.jsx
import { useRef, useImperativeHandle, forwardRef, useCallback, useLayoutEffect, useEffect, useId } from 'react';
import { useTheme } from '@mui/material/styles';
import { keyframes } from '@emotion/react';
import styled from '@emotion/styled';
import screenToWorld from '../utils/screenToWorld';
import dispatchSyntheticMouseEvent from '../utils/dispatchSyntheticMouseEvent';
import TouchLoupe from './TouchLoupe';
import simplifyPolylineRdp from 'Features/geometry/utils/simplifyPolylineRdp';
import {
    TOUCH_PENDING_POINT_CONFIRM_EVENT,
    TOUCH_PENDING_POINT_CLEAR_EVENT,
} from '../utils/touchPendingPointEvents';
import { MapZoomContext, createMapZoomStore } from '../hooks/useMapZoom';
import { MapCameraContext, createMapCameraStore } from '../hooks/useMapCamera';

// Zoom sensitivity constant (same as MapEditorGeneric.jsx)
const ZOOM_SENSITIVITY = 1.0015;

// When true, the --map-zoom CSS variable is NOT updated on every wheel tick:
// it is flushed once, ~150ms after the last tick of the gesture. Children
// consuming --map-zoom in calc() (counter-zoomed strokes, labels, handles)
// scale with the map during the gesture and snap back at the end — this
// avoids a full style recalculation on thousands of paths per wheel tick.
// Set to false to restore the per-tick behavior.
const FREEZE_MAP_ZOOM_DURING_GESTURE = true;
const MAP_ZOOM_FLUSH_DELAY_MS = 150;

// Touch → mouse bridge (see "TOUCH GESTURES" below).
// A finger must travel this far before the gesture is a drag; below, a tap.
const TOUCH_DRAG_THRESHOLD_PX = 8;
const TOUCH_LONG_PRESS_DELAY_MS = 550;
const TOUCH_DOUBLE_TAP_DELAY_MS = 320;
const TOUCH_DOUBLE_TAP_DISTANCE_PX = 30;
// While aiming (touch drawing), the pointer sits this far above the finger.
const TOUCH_AIM_OFFSET_PX = 64;
// A finger is far less precise than a mouse: a touch that lands within this
// distance of a grab handle (vertex of the selected annotation, snap marker)
// is moved onto it, and the whole gesture keeps that offset.
// Freehand stroke: sampling step, vectorization tolerance (Ramer-Douglas-
// Peucker, screen px), distance under which the end closes on the start, and
// delay between the replayed clicks.
const TOUCH_FREEHAND_SAMPLE_PX = 2;
const TOUCH_FREEHAND_TOLERANCE_PX = 7;
const TOUCH_FREEHAND_CLOSE_DISTANCE_PX = 24;
const TOUCH_FREEHAND_CLICK_DELAY_MS = 30;
const TOUCH_GRAB_RADIUS_PX = 26;
const TOUCH_GRAB_SELECTOR = '[data-node-type="VERTEX"], [data-snap-type]';
// Native controls inside the svg (foreignObject inputs, buttons…) keep the
// browser's own touch handling: focus, text selection, click.
const TOUCH_INTERACTIVE_SELECTOR =
    'input, textarea, select, button, a[href], [contenteditable="true"], [contenteditable=""]';

// Pending point of a touch drawing: same blinking fluorescent green as the
// automatic detections (TransientDetectedShapeLayer), constant screen size.
const TOUCH_PENDING_POINT_COLOR = '#00ff00';
const touchPendingPointBlink = keyframes`
  0% { opacity: 0.35; }
  50% { opacity: 1; }
  100% { opacity: 0.35; }
`;
const TouchPendingPointMarker = styled.g`
  animation: ${touchPendingPointBlink} 1s infinite ease-in-out;
  transform: scale(calc(1 / var(--map-zoom, 1)));
`;

function isTouchInteractiveTarget(target) {
    return Boolean(target?.closest?.(TOUCH_INTERACTIVE_SELECTOR));
}

const MapEditorViewport = forwardRef(({
    children,
    onWorldMouseMove,
    onWorldClick,
    onCameraChange,
    staticOverlay,
    htmlOverlay,
    shouldDisablePan,
    // true while a drawing tool is on: a one-finger drag AIMS (offset pointer
    // + loupe) and clicks on release, instead of panning the camera
    touchAimEnabled = false,
    // true while « Main levée » is on for a point-by-point drawing tool: a
    // one-finger drag traces a freehand stroke under the finger, vectorized
    // into clicks (one per kept vertex) when the finger is lifted
    touchFreehandEnabled = false,
    // true when an on-screen control can commit a point (drawing bar of the
    // phone layout): while aiming is on, a tap / the release of an aim drag
    // no longer clicks — it places a PENDING point (blinking green marker),
    // clicked later on TOUCH_PENDING_POINT_CONFIRM_EVENT
    touchConfirmEnabled = false,
    // the pending point is dropped when this key changes (drawing tool)
    touchPendingPointKey = null,
    onTouchPendingPointChange,
    // (clientX, clientY) of the aimed point → client position of the snap the
    // editor shows for it (axis lock, vertex…), or null: the pending point is
    // placed ON the snap, not at the raw aim
    getTouchSnappedPoint,
    // true while a point (vertex) of an annotation is being dragged: a touch
    // drag then shows the loupe, the finger hides the point it moves
    touchDragLoupeEnabled = false,
    // (active) => void, the loupe of a touch point drag is shown / hidden
    onTouchDragLoupeChange,
}, ref) => {
    const theme = useTheme();
    const svgRef = useRef(null);
    // ids of the groups mirrored by the touch loupe (svg <use>)
    const reactId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
    const cameraGroupId = `map-camera-${reactId}`;
    const overlayGroupId = `map-overlay-${reactId}`;
    const cameraGroupRef = useRef(null);
    // JS mirror of --map-zoom (see useMapZoom): same value, same moment.
    const zoomStoreRef = useRef(null);
    if (!zoomStoreRef.current) zoomStoreRef.current = createMapZoomStore(1);

    // 1. ÉTAT DE LA CAMÉRA (Stocké dans une Ref pour la performance)
    const cameraMatrix = useRef({ x: 0, y: 0, k: 1 });

    // LIVE camera store (see useMapCamera): notified on every applied
    // transform, read through selectors only.
    const cameraStoreRef = useRef(null);
    if (!cameraStoreRef.current) {
        cameraStoreRef.current = createMapCameraStore(() => ({
            ...cameraMatrix.current,
            getViewportSize: () => ({
                width: svgRef.current?.clientWidth ?? 0,
                height: svgRef.current?.clientHeight ?? 0,
            }),
        }));
    }

    // 2. ÉTAT DU DRAG (Pour différencier un CLIC d'un GLISSÉ)
    const dragRef = useRef({
        isDown: false,      // Le bouton est enfoncé
        isPanning: false,   // On est officiellement en train de bouger
        startX: 0,
        startY: 0,
        startMatrixX: 0,
        startMatrixY: 0
    });

    // rAF coalescing: wheel/pan can fire several times per frame — only the
    // last matrix of the frame is applied to the DOM.
    const rafIdRef = useRef(null);
    // --map-zoom freeze bookkeeping (A2)
    const zoomFlushTimeoutRef = useRef(null);
    const lastAppliedZoomRef = useRef(null);

    // Writes --map-zoom (consumed by children's calc()) and remembers the
    // last applied value to skip redundant writes (e.g. during a pan).
    const applyZoomVar = () => {
        if (!cameraGroupRef.current) return;
        const { k } = cameraMatrix.current;
        if (lastAppliedZoomRef.current === k) return;
        cameraGroupRef.current.style.setProperty('--map-zoom', k);
        lastAppliedZoomRef.current = k;
        zoomStoreRef.current.set(k);
    };

    // Applies the camera matrix to the DOM via the SVG transform attribute.
    // `flushZoomVar: true` forces an immediate --map-zoom update (gesture end,
    // setCameraMatrix, panBy); otherwise it is deferred to the gesture end.
    const updateTransform = (flushZoomVar = false) => {
        if (cameraGroupRef.current) {
            const { x, y, k } = cameraMatrix.current;
            cameraGroupRef.current.setAttribute('transform', `matrix(${k}, 0, 0, ${k}, ${x}, ${y})`);

            if (!FREEZE_MAP_ZOOM_DURING_GESTURE || flushZoomVar) {
                if (zoomFlushTimeoutRef.current) {
                    clearTimeout(zoomFlushTimeoutRef.current);
                    zoomFlushTimeoutRef.current = null;
                }
                applyZoomVar();
            } else if (lastAppliedZoomRef.current !== k) {
                // gesture in progress: trailing flush after the last tick
                if (zoomFlushTimeoutRef.current) {
                    clearTimeout(zoomFlushTimeoutRef.current);
                }
                zoomFlushTimeoutRef.current = setTimeout(() => {
                    zoomFlushTimeoutRef.current = null;
                    applyZoomVar();
                }, MAP_ZOOM_FLUSH_DELAY_MS);
            }

            cameraStoreRef.current.notify();

            if (onCameraChange) {
                onCameraChange(cameraMatrix.current);
            }
        }
    };

    // Schedules an updateTransform on the next frame (a single DOM apply per
    // frame, last matrix wins). screenToWorld reads the ref directly, so
    // coordinate conversions stay exact between two frames.
    const scheduleUpdateTransform = () => {
        if (rafIdRef.current != null) return;
        rafIdRef.current = requestAnimationFrame(() => {
            rafIdRef.current = null;
            updateTransform();
        });
    };

    useEffect(() => {
        return () => {
            if (rafIdRef.current != null) cancelAnimationFrame(rafIdRef.current);
            if (zoomFlushTimeoutRef.current) clearTimeout(zoomFlushTimeoutRef.current);
        };
    }, []);

    // Fonctions exposées au parent via ref
    useImperativeHandle(ref, () => ({
        panBy: (dx, dy) => {
            cameraMatrix.current.x += dx;
            cameraMatrix.current.y += dy;
            updateTransform(true);
        },
        setCameraMatrix: (_cameraMatrix = { x: 0, y: 0, k: 1 }) => {
            // On extrait les valeurs avec des replis (fallbacks) de sécurité
            const { x, y, k } = _cameraMatrix;

            cameraMatrix.current = {
                x: Number.isFinite(x) ? x : 0,
                y: Number.isFinite(y) ? y : 0,
                k: Number.isFinite(k) ? k : 1,
            };

            updateTransform(true);
        },
        screenToWorld: (screenX, screenY) => {
            return screenToWorld(screenX, screenY, svgRef.current, cameraMatrix.current);
        },
        worldToViewport: (wx, wy) => {
            const { x, y, k } = cameraMatrix.current;
            return {
                x: wx * k + x,
                y: wy * k + y
            };
        },
        worldToScreen: (wx, wy) => {
            if (!svgRef.current) return { x: 0, y: 0 };
            const { x, y, k } = cameraMatrix.current;
            const viewportX = wx * k + x;
            const viewportY = wy * k + y;
            const rect = svgRef.current.getBoundingClientRect();
            return {
                x: viewportX + rect.left,
                y: viewportY + rect.top
            };
        },
        getCameraMatrix: () => {
            return { ...cameraMatrix.current };
        },
        getZoom: () => {
            return cameraMatrix.current.k;
        },
        getViewportSize: () => {
            if (svgRef.current) {
                return {
                    width: svgRef.current.clientWidth,
                    height: svgRef.current.clientHeight
                };
            }
            return { width: 0, height: 0 };
        },
        getViewportRect: () => {
            return svgRef.current?.getBoundingClientRect() ?? null;
        },
        getMousePositions(e) {
            const rect = svgRef.current.getBoundingClientRect();
            return {
                screenPos: { x: e.clientX, y: e.clientY },
                viewportPos: { x: e.clientX - rect.left, y: e.clientY - rect.top }
            }
        }
    }));

    const _screenToWorld = useCallback((screenX, screenY) => {
        return screenToWorld(screenX, screenY, svgRef.current, cameraMatrix.current);
    }, []);

    const _screenToViewport = useCallback((screenX, screenY) => {
        const rect = svgRef.current.getBoundingClientRect();
        const x = screenX - rect.left;
        const y = screenY - rect.top;
        return { x, y };
    }, []);

    // --- A. GESTION DU ZOOM (Reste inchangé, car performant) ---
    const handleWheel = useCallback((e) => {
        e.preventDefault();
        const { x, y, k } = cameraMatrix.current;

        // Use the same zoom sensitivity as MapEditorGeneric.jsx
        const scaleFactor = Math.pow(ZOOM_SENSITIVITY, -e.deltaY);
        const newK = k * scaleFactor;

        const rect = svgRef.current.getBoundingClientRect();
        const mouseX = e.clientX - rect.left;
        const mouseY = e.clientY - rect.top;

        const newX = mouseX - (mouseX - x) * scaleFactor;
        const newY = mouseY - (mouseY - y) * scaleFactor;

        cameraMatrix.current = { x: newX, y: newY, k: newK };
        scheduleUpdateTransform();

        if (onWorldMouseMove) {
            const worldPos = _screenToWorld(e.clientX, e.clientY); // Recalculate world pos
            const viewportPos = _screenToViewport(e.clientX, e.clientY);

            onWorldMouseMove({
                worldPos,
                viewportPos,
                event: e // We can reuse the wheel event as it has clientX/Y
            });
        }
    }, [_screenToWorld, _screenToViewport, onWorldMouseMove]);

    useLayoutEffect(() => {
        const svg = svgRef.current;
        if (!svg) return;
        svg.addEventListener('wheel', handleWheel, { passive: false });
        return () => svg.removeEventListener('wheel', handleWheel);
    }, [handleWheel]);


    // --- B. GESTION DU PANNING (CLIC GAUCHE) ---

    // 1. Début du clic
    const handleMouseDown = (e) => {

        // 1. On vérifie si le Pan est désactivé par le parent
        if (shouldDisablePan && shouldDisablePan(e)) {
            return;
        }

        // On n'accepte que le Clic Gauche (button 0) pour le Pan ici
        if (e.button !== 0) return;

        dragRef.current = {
            isDown: true,
            isPanning: false, // On ne sait pas encore si c'est un Pan ou un Clic
            startX: e.clientX,
            startY: e.clientY,
            startMatrixX: cameraMatrix.current.x,
            startMatrixY: cameraMatrix.current.y
        };

        // On écoute sur WINDOW pour ne pas perdre le focus si la souris sort du SVG
        window.addEventListener('mousemove', handleWindowMouseMove);
        window.addEventListener('mouseup', handleWindowMouseUp);
    };

    // 2. Mouvement (Appliqué à la window)
    const handleWindowMouseMove = (e) => {
        if (!dragRef.current.isDown) return;

        const dx = e.clientX - dragRef.current.startX;
        const dy = e.clientY - dragRef.current.startY;

        // Seuil de tolérance (3 pixels) pour distinguer un Clic maladroit d'un vrai Pan
        if (!dragRef.current.isPanning) {
            if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
                dragRef.current.isPanning = true;
                // Optionnel : Changer le curseur globalement via le body
                document.body.style.cursor = 'grabbing';
            }
        }

        if (dragRef.current.isPanning) {
            e.preventDefault(); // Empêcher la sélection de texte native
            cameraMatrix.current.x = dragRef.current.startMatrixX + dx;
            cameraMatrix.current.y = dragRef.current.startMatrixY + dy;
            scheduleUpdateTransform();
            if (onWorldMouseMove) {
                const worldPos = _screenToWorld(e.clientX, e.clientY);
                const viewportPos = _screenToViewport(e.clientX, e.clientY);

                onWorldMouseMove({
                    worldPos,
                    viewportPos,
                    event: e,
                    isPanning: true
                });
            }
        }
    };

    // 3. Relâchement (Fin du Pan ou Validation du Clic)
    const handleWindowMouseUp = (e) => {
        // Nettoyage des événements globaux
        window.removeEventListener('mousemove', handleWindowMouseMove);
        window.removeEventListener('mouseup', handleWindowMouseUp);
        document.body.style.cursor = ''; // Reset curseur

        // LOGIQUE CRITIQUE : Clic vs Pan
        if (dragRef.current.isPanning) {
            // C'était un Pan, on ne fait rien d'autre (la caméra a bougé)
        } else {
            // On n'a pas assez bougé -> C'est un CLIC "propre"
            // On appelle le callback du parent pour gérer la sélection d'objet
            if (onWorldClick) {
                const worldPos = _screenToWorld(e.clientX, e.clientY);
                const viewportPos = _screenToViewport(e.clientX, e.clientY);
                onWorldClick({ event: e, worldPos, viewportPos });
            }
        }

        // Reset state
        dragRef.current.isDown = false;
        dragRef.current.isPanning = false;
    };


    // --- B'. TOUCH GESTURES ---
    // The whole editor interaction (pan, click, node / vertex drag, hover,
    // context menu) is written with mouse events. A single finger REPLAYS
    // them (touch → mouse bridge), two fingers pinch-zoom / pan the camera:
    //   - tap                 → mousedown + mouseup + click (+ dblclick)
    //   - drag                → mousedown at the start point, mousemove…,
    //                           mouseup: a pan on the background, a drag on a
    //                           node, exactly like the mouse
    //   - long press          → contextmenu
    //   - drag while AIMING   → (touchAimEnabled, i.e. a drawing tool is on)
    //                           the pointer is offset ABOVE the finger and
    //                           only hovers; the click happens on release, a
    //                           loupe shows the aimed area
    //   - PENDING POINT       → (touchConfirmEnabled, while aiming) neither
    //                           the tap nor the release of an aim drag
    //                           clicks: they place a blinking pending point,
    //                           moved by the next tap / aim and clicked when
    //                           the drawing bar confirms it
    //   - drag in FREEHAND    → (touchFreehandEnabled) the finger traces a
    //                           stroke; on release it is simplified
    //                           (Ramer-Douglas-Peucker) and each kept vertex
    //                           is replayed as a click, so the points go
    //                           through the regular drawing pipeline
    //   - 2 fingers           → pinch zoom + pan, never a click
    // The browser's own compatibility mouse events are cancelled (touchstart
    // preventDefault) so nothing is handled twice. No pointer capture: the
    // synthetic events are dispatched on the element under the point, which
    // keeps the hit detection of the nodes.
    const touchAimEnabledRef = useRef(touchAimEnabled);
    touchAimEnabledRef.current = touchAimEnabled;
    const touchFreehandEnabledRef = useRef(touchFreehandEnabled);
    touchFreehandEnabledRef.current = touchFreehandEnabled;
    const touchConfirmEnabledRef = useRef(touchConfirmEnabled);
    touchConfirmEnabledRef.current = touchConfirmEnabled;
    const onTouchPendingPointChangeRef = useRef(onTouchPendingPointChange);
    onTouchPendingPointChangeRef.current = onTouchPendingPointChange;
    const getTouchSnappedPointRef = useRef(getTouchSnappedPoint);
    getTouchSnappedPointRef.current = getTouchSnappedPoint;
    const touchDragLoupeEnabledRef = useRef(touchDragLoupeEnabled);
    touchDragLoupeEnabledRef.current = touchDragLoupeEnabled;
    const onTouchDragLoupeChangeRef = useRef(onTouchDragLoupeChange);
    onTouchDragLoupeChangeRef.current = onTouchDragLoupeChange;
    const touchDragLoupeActiveRef = useRef(false);
    const loupeRef = useRef(null);
    const freehandPathRef = useRef(null);
    const pendingPointGroupRef = useRef(null);
    const pendingPointRef = useRef(null); // { x, y } in world coordinates
    const touchRef = useRef({
        stroke: [],          // FREEHAND: finger positions, client coordinates
        replaying: false,    // FREEHAND: the vertices are being clicked
        pointers: new Map(), // pointerId -> { x, y } in client coordinates
        mode: null,          // PENDING | MOUSE | AIM | PINCH | PINCH_PAN | DONE
        start: null,         // { x, y } of the first finger (grab offset applied)
        offset: { x: 0, y: 0 }, // grab offset, added to every finger position
        last: null,          // last { x, y } sent to the editor
        hoverTarget: null,   // element under the last synthetic mousemove
        longPressTimeout: null,
        pinchStart: null,    // { distance, centerX, centerY, matrix }
        panStart: null,      // { x, y, matrixX, matrixY } (PINCH_PAN)
        lastTap: null,       // { x, y, time } for the double tap
    });

    const getTouchTarget = (x, y) => {
        const element = document.elementFromPoint(x, y);
        return element && svgRef.current?.contains(element) ? element : svgRef.current;
    };

    // mousemove at (x, y), with the mouseout / mouseover pair when the element
    // under the point changes (React derives onMouseEnter / onMouseLeave).
    const emitTouchMove = (x, y, buttons = 0) => {
        const touch = touchRef.current;
        const target = getTouchTarget(x, y);
        const previous = touch.hoverTarget?.isConnected ? touch.hoverTarget : null;
        if (previous !== target) {
            if (previous) {
                dispatchSyntheticMouseEvent('mouseout', { target: previous, x, y, buttons, relatedTarget: target });
            }
            dispatchSyntheticMouseEvent('mouseover', { target, x, y, buttons, relatedTarget: previous });
            touch.hoverTarget = target;
        }
        dispatchSyntheticMouseEvent('mousemove', { target, x, y, buttons });
        touch.last = { x, y };
    };

    const emitTouchClick = (x, y) => {
        const touch = touchRef.current;
        const target = getTouchTarget(x, y);
        const now = Date.now();
        const isDoubleTap = Boolean(
            touch.lastTap &&
            now - touch.lastTap.time < TOUCH_DOUBLE_TAP_DELAY_MS &&
            Math.hypot(x - touch.lastTap.x, y - touch.lastTap.y) < TOUCH_DOUBLE_TAP_DISTANCE_PX
        );
        const detail = isDoubleTap ? 2 : 1;
        dispatchSyntheticMouseEvent('mousedown', { target, x, y, buttons: 1, detail });
        dispatchSyntheticMouseEvent('mouseup', { target, x, y, detail });
        dispatchSyntheticMouseEvent('click', { target, x, y, detail });
        if (isDoubleTap) dispatchSyntheticMouseEvent('dblclick', { target, x, y, detail });
        touch.lastTap = isDoubleTap ? null : { x, y, time: now };
    };

    // PENDING POINT (touchConfirmEnabled): stored in world coordinates, so it
    // follows the map when the camera is pinched / panned before the commit.
    // The editor has just hovered (x, y) (emitTouchMove): when it snapped the
    // cursor, the marker lands on the snapped position.
    const setPendingPoint = (x, y) => {
        const snapped = getTouchSnappedPointRef.current?.(x, y);
        const world = _screenToWorld(snapped?.x ?? x, snapped?.y ?? y);
        const hadPendingPoint = Boolean(pendingPointRef.current);
        pendingPointRef.current = world;
        const group = pendingPointGroupRef.current;
        if (group) {
            group.setAttribute('transform', `translate(${world.x}, ${world.y})`);
            group.style.display = '';
        }
        if (!hadPendingPoint) onTouchPendingPointChangeRef.current?.(true);
    };

    const clearPendingPoint = () => {
        if (!pendingPointRef.current) return;
        pendingPointRef.current = null;
        if (pendingPointGroupRef.current) pendingPointGroupRef.current.style.display = 'none';
        onTouchPendingPointChangeRef.current?.(false);
    };

    // Commits the pending point: the click the tap / aim did not send.
    const confirmPendingPoint = () => {
        const world = pendingPointRef.current;
        const touch = touchRef.current;
        if (!world || !svgRef.current || touch.replaying || touch.mode) return;
        const rect = svgRef.current.getBoundingClientRect();
        const { x: cx, y: cy, k } = cameraMatrix.current;
        const x = world.x * k + cx + rect.left;
        const y = world.y * k + cy + rect.top;
        clearPendingPoint();
        // two points committed quickly are never a double click
        touch.lastTap = null;
        emitTouchMove(x, y);
        emitTouchClick(x, y);
    };

    // Nearest grab handle around (x, y): its center, or null.
    const findTouchGrabPoint = (x, y) => {
        let best = null;
        svgRef.current.querySelectorAll(TOUCH_GRAB_SELECTOR).forEach((element) => {
            const rect = element.getBoundingClientRect();
            const cx = rect.left + rect.width / 2;
            const cy = rect.top + rect.height / 2;
            const distance = Math.hypot(cx - x, cy - y);
            if (distance > TOUCH_GRAB_RADIUS_PX) return;
            if (!best || distance < best.distance) best = { x: cx, y: cy, distance };
        });
        return best;
    };

    const getAimPoint = (x, y) => {
        const rect = svgRef.current.getBoundingClientRect();
        return { x, y: Math.max(rect.top + 1, y - TOUCH_AIM_OFFSET_PX) };
    };

    const updateLoupe = (x, y) => {
        const rect = svgRef.current.getBoundingClientRect();
        loupeRef.current?.show({
            x: x - rect.left,
            y: y - rect.top,
            viewportWidth: rect.width,
            mapZoom: lastAppliedZoomRef.current ?? cameraMatrix.current.k,
        });
    };

    // Loupe of a touch point drag (MOUSE mode): notifies only on change.
    const setTouchDragLoupeActive = (active) => {
        if (touchDragLoupeActiveRef.current === active) return;
        touchDragLoupeActiveRef.current = active;
        onTouchDragLoupeChangeRef.current?.(active);
    };

    // Raw freehand stroke, drawn in viewport coordinates over the map.
    const drawFreehandStroke = (stroke) => {
        const path = freehandPathRef.current;
        if (!path) return;
        const rect = svgRef.current.getBoundingClientRect();
        path.setAttribute(
            'points',
            stroke.map((p) => `${p.x - rect.left},${p.y - rect.top}`).join(' ')
        );
    };

    // Vectorizes the stroke and clicks each vertex, one after the other: the
    // click handler of the editor is async (snapping), hence the delay.
    const commitFreehandStroke = async () => {
        const touch = touchRef.current;
        let vertices = simplifyPolylineRdp(touch.stroke, TOUCH_FREEHAND_TOLERANCE_PX);
        // a loop back to the start is a closed shape: the last vertex would
        // duplicate the first one
        if (vertices.length > 3) {
            const first = vertices[0];
            const last = vertices[vertices.length - 1];
            if (Math.hypot(last.x - first.x, last.y - first.y) < TOUCH_FREEHAND_CLOSE_DISTANCE_PX) {
                vertices = vertices.slice(0, -1);
            }
        }
        touch.replaying = true;
        try {
            for (const { x, y } of vertices) {
                if (!svgRef.current || !touchFreehandEnabledRef.current) break;
                emitTouchMove(x, y);
                const target = getTouchTarget(x, y);
                dispatchSyntheticMouseEvent('mousedown', { target, x, y, buttons: 1, detail: 1 });
                dispatchSyntheticMouseEvent('mouseup', { target, x, y, detail: 1 });
                dispatchSyntheticMouseEvent('click', { target, x, y, detail: 1 });
                await new Promise((resolve) => setTimeout(resolve, TOUCH_FREEHAND_CLICK_DELAY_MS));
            }
        } finally {
            touch.replaying = false;
            touch.lastTap = null;
            touch.stroke = [];
            drawFreehandStroke([]);
        }
    };

    const clearLongPress = () => {
        if (touchRef.current.longPressTimeout) {
            clearTimeout(touchRef.current.longPressTimeout);
            touchRef.current.longPressTimeout = null;
        }
    };

    const getPinchState = () => {
        const [a, b] = [...touchRef.current.pointers.values()];
        const rect = svgRef.current.getBoundingClientRect();
        return {
            distance: Math.hypot(a.x - b.x, a.y - b.y),
            centerX: (a.x + b.x) / 2 - rect.left,
            centerY: (a.y + b.y) / 2 - rect.top,
        };
    };

    const startPinch = () => {
        const touch = touchRef.current;
        touch.mode = 'PINCH';
        touch.pinchStart = { ...getPinchState(), matrix: { ...cameraMatrix.current } };
    };

    const removeTouchWindowListeners = () => {
        window.removeEventListener('pointermove', handleWindowPointerMove);
        window.removeEventListener('pointerup', handleWindowPointerEnd);
        window.removeEventListener('pointercancel', handleWindowPointerEnd);
    };

    const handleWindowPointerMove = (e) => {
        const touch = touchRef.current;
        if (!touch.pointers.has(e.pointerId)) return;
        touch.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

        if (touch.mode === 'PINCH') {
            if (touch.pointers.size < 2) return;
            const start = touch.pinchStart;
            const { distance, centerX, centerY } = getPinchState();
            if (!(start.distance > 0) || !(distance > 0)) return;
            const scaleFactor = distance / start.distance;
            // The world point under the initial pinch center follows the
            // current center: zoom and two-finger pan in a single gesture.
            cameraMatrix.current = {
                k: start.matrix.k * scaleFactor,
                x: centerX - (start.centerX - start.matrix.x) * scaleFactor,
                y: centerY - (start.centerY - start.matrix.y) * scaleFactor,
            };
            scheduleUpdateTransform();
            return;
        }

        if (touch.mode === 'PINCH_PAN') {
            cameraMatrix.current.x = touch.panStart.matrixX + e.clientX - touch.panStart.x;
            cameraMatrix.current.y = touch.panStart.matrixY + e.clientY - touch.panStart.y;
            scheduleUpdateTransform();
            return;
        }

        if (touch.mode === 'PENDING') {
            const dx = e.clientX + touch.offset.x - touch.start.x;
            const dy = e.clientY + touch.offset.y - touch.start.y;
            if (Math.hypot(dx, dy) < TOUCH_DRAG_THRESHOLD_PX) return;
            clearLongPress();
            if (touchFreehandEnabledRef.current) {
                touch.mode = 'FREEHAND';
                touch.stroke = [{ ...touch.start }];
            } else if (touchAimEnabledRef.current) {
                touch.mode = 'AIM';
            } else {
                touch.mode = 'MOUSE';
                // target resolved NOW: the hover sent on touch down may have
                // rendered a snap marker under the point since then
                dispatchSyntheticMouseEvent('mousedown', {
                    target: getTouchTarget(touch.start.x, touch.start.y),
                    x: touch.start.x,
                    y: touch.start.y,
                    buttons: 1,
                    detail: 1,
                });
            }
        }

        if (touch.mode === 'MOUSE') {
            const x = e.clientX + touch.offset.x;
            const y = e.clientY + touch.offset.y;
            emitTouchMove(x, y, 1);
            // point drag: the dragged point sits under the finger
            if (touchDragLoupeEnabledRef.current) {
                updateLoupe(x, y);
                setTouchDragLoupeActive(true);
            }
        } else if (touch.mode === 'AIM') {
            const aim = getAimPoint(e.clientX, e.clientY);
            emitTouchMove(aim.x, aim.y);
            updateLoupe(aim.x, aim.y);
        } else if (touch.mode === 'FREEHAND') {
            const previous = touch.stroke[touch.stroke.length - 1];
            if (Math.hypot(e.clientX - previous.x, e.clientY - previous.y) < TOUCH_FREEHAND_SAMPLE_PX) return;
            touch.stroke.push({ x: e.clientX, y: e.clientY });
            drawFreehandStroke(touch.stroke);
        }
    };

    const handleWindowPointerEnd = (e) => {
        const touch = touchRef.current;
        if (!touch.pointers.delete(e.pointerId)) return;

        if (touch.pointers.size > 0) {
            // one finger lifted after a pinch: the other one keeps panning
            const [pointer] = [...touch.pointers.values()];
            touch.mode = 'PINCH_PAN';
            touch.panStart = {
                x: pointer.x,
                y: pointer.y,
                matrixX: cameraMatrix.current.x,
                matrixY: cameraMatrix.current.y,
            };
            return;
        }

        removeTouchWindowListeners();
        clearLongPress();
        const mode = touch.mode;
        const cancelled = e.type === 'pointercancel';
        touch.mode = null;
        loupeRef.current?.hide();
        setTouchDragLoupeActive(false);

        const x = e.clientX + touch.offset.x;
        const y = e.clientY + touch.offset.y;
        // the point is only aimed: committed by an explicit confirmation
        const confirmsPoint = touchConfirmEnabledRef.current && touchAimEnabledRef.current;
        if (mode === 'MOUSE') {
            // end of the drag (released or cancelled): never leave it open
            dispatchSyntheticMouseEvent('mouseup', { target: getTouchTarget(x, y), x, y });
        } else if (mode === 'PENDING' && !cancelled) {
            if (confirmsPoint) {
                emitTouchMove(x, y);
                setPendingPoint(x, y);
            } else emitTouchClick(x, y);
        } else if (mode === 'AIM' && !cancelled) {
            const aim = getAimPoint(e.clientX, e.clientY);
            emitTouchMove(aim.x, aim.y);
            if (confirmsPoint) setPendingPoint(aim.x, aim.y);
            else emitTouchClick(aim.x, aim.y);
        } else if (mode === 'FREEHAND') {
            if (cancelled) {
                touch.stroke = [];
                drawFreehandStroke([]);
            } else {
                touch.stroke.push({ x: e.clientX, y: e.clientY });
                commitFreehandStroke();
            }
        }
    };

    const handlePointerDown = (e) => {
        if (e.pointerType !== 'touch') return;
        if (isTouchInteractiveTarget(e.target)) return;
        const touch = touchRef.current;
        // the vertices of a freehand stroke are being clicked
        if (touch.replaying) return;

        if (touch.pointers.size === 0) {
            touch.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
            touch.mode = 'PENDING';
            const grab = touchAimEnabledRef.current ? null : findTouchGrabPoint(e.clientX, e.clientY);
            touch.offset = grab ? { x: grab.x - e.clientX, y: grab.y - e.clientY } : { x: 0, y: 0 };
            touch.start = { x: e.clientX + touch.offset.x, y: e.clientY + touch.offset.y };
            window.addEventListener('pointermove', handleWindowPointerMove);
            window.addEventListener('pointerup', handleWindowPointerEnd);
            window.addEventListener('pointercancel', handleWindowPointerEnd);
            // hover first, like a mouse reaching the point before it clicks
            emitTouchMove(touch.start.x, touch.start.y);
            clearLongPress();
            touch.longPressTimeout = setTimeout(() => {
                touch.longPressTimeout = null;
                if (touch.mode !== 'PENDING') return;
                touch.mode = 'DONE';
                dispatchSyntheticMouseEvent('contextmenu', {
                    target: getTouchTarget(touch.start.x, touch.start.y),
                    x: touch.start.x,
                    y: touch.start.y,
                });
            }, TOUCH_LONG_PRESS_DELAY_MS);
            return;
        }

        // second finger
        if (touch.pointers.size !== 1) return;
        if (touch.mode === 'MOUSE') {
            // Only a camera pan turns into a pinch: its mouseup is a plain
            // "end of pan" (no click). A node / vertex drag keeps going, the
            // second finger is ignored.
            if (!dragRef.current.isPanning) return;
            dispatchSyntheticMouseEvent('mouseup', {
                target: svgRef.current,
                x: touch.last?.x ?? e.clientX,
                y: touch.last?.y ?? e.clientY,
            });
        } else if (touch.mode === 'FREEHAND') {
            // a second finger drops the stroke: the gesture becomes a pinch
            touch.stroke = [];
            drawFreehandStroke([]);
        } else if (touch.mode !== 'PENDING' && touch.mode !== 'AIM' && touch.mode !== 'PINCH_PAN') {
            return;
        }
        clearLongPress();
        loupeRef.current?.hide();
        touch.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        startPinch();
    };

    // Cancels the browser's compatibility mouse events of the touches handled
    // by the bridge (they would replay the click a second time).
    useEffect(() => {
        const svg = svgRef.current;
        if (!svg) return;
        const handleTouchStart = (e) => {
            if (isTouchInteractiveTarget(e.target)) return;
            if (e.cancelable) e.preventDefault();
        };
        svg.addEventListener('touchstart', handleTouchStart, { passive: false });
        return () => {
            svg.removeEventListener('touchstart', handleTouchStart);
            removeTouchWindowListeners();
            clearLongPress();
            setTouchDragLoupeActive(false);
        };
    }, []);

    // The pending point only lives while a point-by-point tool is aiming.
    useEffect(() => {
        clearPendingPoint();
    }, [touchAimEnabled, touchConfirmEnabled, touchFreehandEnabled, touchPendingPointKey]);

    // Requests of the on-screen drawing bar (see touchPendingPointEvents).
    const confirmPendingPointRef = useRef(confirmPendingPoint);
    confirmPendingPointRef.current = confirmPendingPoint;
    const clearPendingPointRef = useRef(clearPendingPoint);
    clearPendingPointRef.current = clearPendingPoint;
    useEffect(() => {
        const handleConfirm = () => confirmPendingPointRef.current();
        const handleClear = () => clearPendingPointRef.current();
        window.addEventListener(TOUCH_PENDING_POINT_CONFIRM_EVENT, handleConfirm);
        window.addEventListener(TOUCH_PENDING_POINT_CLEAR_EVENT, handleClear);
        return () => {
            window.removeEventListener(TOUCH_PENDING_POINT_CONFIRM_EVENT, handleConfirm);
            window.removeEventListener(TOUCH_PENDING_POINT_CLEAR_EVENT, handleClear);
            clearPendingPointRef.current();
        };
    }, []);


    // --- C. GESTION DU HOVER ---
    const handleMouseMove = (e) => {
        // Si on est en train de déplacer la caméra, on ignore le calcul de hover (optimisation)
        if (dragRef.current.isDown) return;

        const worldPos = _screenToWorld(e.clientX, e.clientY);
        const viewportPos = _screenToViewport(e.clientX, e.clientY);

        if (onWorldMouseMove) {
            onWorldMouseMove({ worldPos, viewportPos, event: e, isPanning: false });
        }
    };

    return (
        <MapZoomContext.Provider value={zoomStoreRef.current}>
        <MapCameraContext.Provider value={cameraStoreRef.current}>
        <div style={{ width: '100%', height: '100%', overflow: 'hidden', position: 'relative' }}>
            <svg
                ref={svgRef}
                data-capture-keep
                width="100%"
                height="100%"
                onMouseMove={handleMouseMove} // Hover (calcul coordonnées)
                onMouseDown={handleMouseDown} // Début interaction (Pan ou Clic)
                onPointerDown={handlePointerDown} // Touch gestures (pan / pinch)
                style={{
                    cursor: dragRef.current.isPanning ? 'grabbing' : 'default',
                    touchAction: 'none' // Empêche le zoom/scroll natif sur tactile
                }}
            >
                <g ref={cameraGroupRef} id={cameraGroupId}>
                    {children}

                    {/* pending point of a touch drawing, world coordinates */}
                    <g
                        ref={pendingPointGroupRef}
                        style={{ display: 'none', pointerEvents: 'none' }}
                    >
                        <TouchPendingPointMarker
                            fill="none"
                            stroke={TOUCH_PENDING_POINT_COLOR}
                            strokeWidth={2.5}
                            strokeLinecap="round"
                        >
                            {/* dark halo: the green stays readable on a white plan */}
                            <circle r={12} stroke="rgba(0, 0, 0, 0.55)" strokeWidth={5} />
                            <circle r={12} />
                            <line x1={-22} y1={0} x2={-6} y2={0} />
                            <line x1={6} y1={0} x2={22} y2={0} />
                            <line x1={0} y1={-22} x2={0} y2={-6} />
                            <line x1={0} y1={6} x2={0} y2={22} />
                            <circle r={2} fill={TOUCH_PENDING_POINT_COLOR} stroke="none" />
                        </TouchPendingPointMarker>
                    </g>
                </g>

                <g id={overlayGroupId}>{staticOverlay}</g>

                {/* raw freehand stroke (touch), viewport coordinates */}
                <polyline
                    ref={freehandPathRef}
                    fill="none"
                    stroke={theme.palette.secondary.main}
                    strokeWidth={3}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    style={{ pointerEvents: 'none' }}
                />
            </svg>
            <TouchLoupe
                ref={loupeRef}
                cameraGroupId={cameraGroupId}
                overlayGroupId={overlayGroupId}
            />
            <div style={{
                position: 'absolute', inset: 0,
                pointerEvents: 'none'
            }}>
                {htmlOverlay}
            </div>
        </div >
        </MapCameraContext.Provider>
        </MapZoomContext.Provider>
    );
});

export default MapEditorViewport;