// components/MapEditorViewport.jsx
import { useRef, useImperativeHandle, forwardRef, useCallback, useLayoutEffect, useEffect } from 'react';
import screenToWorld from '../utils/screenToWorld';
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

// Touch gestures: a finger must travel this far (px) before the gesture is a
// pan; below, it stays a tap (the browser then emits the compatibility mouse
// events, handled by the mouse path as a regular click).
const TOUCH_PAN_THRESHOLD_PX = 6;

const MapEditorViewport = forwardRef(({
    children,
    onWorldMouseMove,
    onWorldClick,
    onCameraChange,
    staticOverlay,
    htmlOverlay,
    shouldDisablePan,
}, ref) => {
    const svgRef = useRef(null);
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


    // --- B'. TOUCH GESTURES (1 finger = pan, 2 fingers = pinch zoom + pan) ---
    // Only touch pointers are handled here: the mouse keeps the mouse path
    // above. A tap is left to the browser's compatibility mouse events
    // (mousemove / mousedown / mouseup), so it reaches onWorldClick and the
    // parent's mouse handlers exactly like a click. No pointer capture: it
    // would retarget those compatibility events to the svg and break the hit
    // detection of the nodes.
    const touchRef = useRef({
        pointers: new Map(), // pointerId -> { x, y } in client coordinates
        moved: false,        // the gesture panned or pinched (not a tap)
        panStart: null,      // { x, y, matrixX, matrixY }
        pinchStart: null,    // { distance, centerX, centerY, matrix }
    });

    const getPinchState = () => {
        const [a, b] = [...touchRef.current.pointers.values()];
        const rect = svgRef.current.getBoundingClientRect();
        return {
            distance: Math.hypot(a.x - b.x, a.y - b.y),
            centerX: (a.x + b.x) / 2 - rect.left,
            centerY: (a.y + b.y) / 2 - rect.top,
        };
    };

    const startTouchPan = () => {
        const [pointer] = [...touchRef.current.pointers.values()];
        touchRef.current.pinchStart = null;
        touchRef.current.panStart = {
            x: pointer.x,
            y: pointer.y,
            matrixX: cameraMatrix.current.x,
            matrixY: cameraMatrix.current.y,
        };
    };

    const handleWindowPointerMove = (e) => {
        const touch = touchRef.current;
        if (!touch.pointers.has(e.pointerId)) return;
        touch.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

        if (touch.pointers.size >= 2 && touch.pinchStart) {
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

        if (touch.pointers.size === 1 && touch.panStart) {
            const dx = e.clientX - touch.panStart.x;
            const dy = e.clientY - touch.panStart.y;
            if (!touch.moved) {
                if (Math.hypot(dx, dy) < TOUCH_PAN_THRESHOLD_PX) return;
                touch.moved = true;
            }
            cameraMatrix.current.x = touch.panStart.matrixX + dx;
            cameraMatrix.current.y = touch.panStart.matrixY + dy;
            scheduleUpdateTransform();
            if (onWorldMouseMove) {
                onWorldMouseMove({
                    worldPos: _screenToWorld(e.clientX, e.clientY),
                    viewportPos: _screenToViewport(e.clientX, e.clientY),
                    event: e,
                    isPanning: true,
                });
            }
        }
    };

    const handleWindowPointerEnd = (e) => {
        const touch = touchRef.current;
        if (!touch.pointers.delete(e.pointerId)) return;

        if (touch.pointers.size === 1) {
            // one finger lifted after a pinch: the other one keeps panning
            startTouchPan();
        } else if (touch.pointers.size === 0) {
            window.removeEventListener('pointermove', handleWindowPointerMove);
            window.removeEventListener('pointerup', handleWindowPointerEnd);
            window.removeEventListener('pointercancel', handleWindowPointerEnd);
            touch.panStart = null;
            touch.pinchStart = null;
        }
    };

    const handlePointerDown = (e) => {
        if (e.pointerType !== 'touch') return;
        const touch = touchRef.current;

        if (touch.pointers.size === 0) {
            if (shouldDisablePan && shouldDisablePan(e)) return;
            touch.moved = false;
            window.addEventListener('pointermove', handleWindowPointerMove);
            window.addEventListener('pointerup', handleWindowPointerEnd);
            window.addEventListener('pointercancel', handleWindowPointerEnd);
        }
        // a 3rd finger is ignored
        if (touch.pointers.size >= 2) return;

        touch.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

        if (touch.pointers.size === 1) {
            startTouchPan();
        } else {
            touch.moved = true;
            touch.panStart = null;
            touch.pinchStart = {
                ...getPinchState(),
                matrix: { ...cameraMatrix.current },
            };
        }
    };

    // After a pan / pinch, cancel the compatibility mouse events (and the
    // click) the browser may still emit when the finger barely moved.
    useEffect(() => {
        const svg = svgRef.current;
        if (!svg) return;
        const handleTouchEnd = (e) => {
            if (touchRef.current.moved && e.cancelable) e.preventDefault();
        };
        svg.addEventListener('touchend', handleTouchEnd, { passive: false });
        return () => {
            svg.removeEventListener('touchend', handleTouchEnd);
            window.removeEventListener('pointermove', handleWindowPointerMove);
            window.removeEventListener('pointerup', handleWindowPointerEnd);
            window.removeEventListener('pointercancel', handleWindowPointerEnd);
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
                <g ref={cameraGroupRef}>
                    {children}
                </g>

                {staticOverlay}
            </svg>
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