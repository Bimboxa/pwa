import { useEffect, useRef, useState } from "react";

import { useDispatch, useSelector } from "react-redux";

import {
  selectOffsetZoneMove,
  setOffsetZoneMoveGrabbed,
  setOffsetZoneMoveLiveOffset,
  stopOffsetZoneMove,
} from "../offsetZoneMoveSlice";

import {
  IconButton,
  InputBase,
  Paper,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";

import { getActiveThreedEditor } from "Features/threedEditor/services/threedEditorRegistry";

import { Quaternion, Raycaster, Vector2, Vector3 } from "three";

import updateOffsetZoneOffsetService from "../services/updateOffsetZoneOffsetService";
import getNormalLineParam from "../utils/getNormalLineParam";

// « Déplacer » (M) on an offset zone, 3D editor — pointer logic and helper.
//
// The zone slides ALONG THE NORMAL of its base map, never in its plane (on an
// elevation: no change of height). First click: start point, on the zone;
// the pointer then drives the shift (closest point of the normal line through
// the start point to the pointer ray); second click: commit. The helper shows
// the shift in meters and lets it be typed (Enter commits). Escape cancels.
//
// The listeners sit on the canvas itself: a drag still orbits the camera,
// only a still click is taken (and kept from the editor's own picking).

const CLICK_MOVE_TOLERANCE_PX = 4;
const round3 = (value) => Math.round(value * 1000) / 1000;

export default function MoveOffsetZoneOverlayThreed() {
  const dispatch = useDispatch();

  // strings

  const titleS = "Déplacer la zone";
  const grabHelperS =
    "Cliquez un point de départ, ou saisissez le décalage (Entrée)";
  const dropHelperS =
    "Cliquez la destination — déplacement le long de la normale (Échap : annuler)";
  const unitS = "m";
  const closeS = "Quitter le déplacement";

  // data

  const move = useSelector(selectOffsetZoneMove);
  const { active, zoneId, baseMapId, liveOffset, grabbed } = move;

  // state

  const [draft, setDraft] = useState(null);

  // Latest values for the DOM listeners (registered once per activation).
  const stateRef = useRef(move);
  stateRef.current = move;
  // { origin, normal } of the normal line through the start point (world).
  const lineRef = useRef(null);

  // helpers

  function getImagesManager() {
    return getActiveThreedEditor()?.sceneManager?.imagesManager ?? null;
  }

  function applyLive(value) {
    const { baseMapId: bmId, zoneId: zId } = stateRef.current;
    getImagesManager()?.setZoneOffsetLive?.(bmId, zId, value);
  }

  async function commit(value) {
    const { zoneId: zId, startOffset: start } = stateRef.current;
    const next = round3(value);
    lineRef.current = null;
    dispatch(stopOffsetZoneMove());
    if (!Number.isFinite(next) || next === start) {
      applyLive(start);
      return;
    }
    applyLive(next);
    await updateOffsetZoneOffsetService({
      zoneId: zId,
      zoneOffset: next,
      dispatch,
    });
  }

  function cancel() {
    applyLive(stateRef.current.startOffset);
    lineRef.current = null;
    dispatch(stopOffsetZoneMove());
  }

  // effect — pointer and keyboard, while the tool is armed

  useEffect(() => {
    if (!active) return undefined;
    const editor = getActiveThreedEditor();
    const dom = editor?.sceneManager?.renderer?.domElement;
    const camera = editor?.sceneManager?.camera;
    const group = editor?.sceneManager?.imagesManager?.getGroup(baseMapId);
    if (!dom || !camera || !group) {
      dispatch(stopOffsetZoneMove());
      return undefined;
    }

    const raycaster = new Raycaster();
    const ndc = new Vector2();
    const normal = new Vector3();
    const quaternion = new Quaternion();
    let downAt = null;

    const getRay = (event) => {
      const rect = dom.getBoundingClientRect();
      ndc.set(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(ndc, camera);
      return raycaster.ray;
    };

    // Unit normal of the base map (its local +Z), in world space.
    const getNormal = () => {
      group.updateWorldMatrix(true, false);
      group.getWorldQuaternion(quaternion);
      return normal.set(0, 0, 1).applyQuaternion(quaternion).normalize();
    };

    // Start point: where the pointer ray meets the plane of the zone (the
    // base map plane shifted by the current offset); the centre of that
    // plane when the view is edge-on.
    const grab = (event) => {
      const ray = getRay(event);
      const n = getNormal().clone();
      const planePoint = group
        .getWorldPosition(new Vector3())
        .addScaledVector(n, stateRef.current.startOffset);
      const denom = n.dot(ray.direction);
      let origin = planePoint;
      if (Math.abs(denom) > 1e-4) {
        const s = n.dot(planePoint.clone().sub(ray.origin)) / denom;
        if (Number.isFinite(s) && s > 0) {
          origin = ray.origin.clone().addScaledVector(ray.direction, s);
        }
      }
      lineRef.current = { origin, normal: n };
      dispatch(setOffsetZoneMoveGrabbed(true));
    };

    const getOffsetAt = (event) => {
      const line = lineRef.current;
      if (!line) return null;
      const ray = getRay(event);
      const t = getNormalLineParam({
        origin: line.origin,
        normal: line.normal,
        rayOrigin: ray.origin,
        rayDirection: ray.direction,
      });
      if (t == null) return null;
      return round3(stateRef.current.startOffset + t);
    };

    const handlePointerDown = (event) => {
      downAt = { x: event.clientX, y: event.clientY };
    };

    const handlePointerMove = (event) => {
      if (!stateRef.current.grabbed || event.buttons !== 0) return;
      const value = getOffsetAt(event);
      if (value == null) return;
      applyLive(value);
      dispatch(setOffsetZoneMoveLiveOffset(value));
    };

    // Capture phase, on the parent: the click never reaches the editor's
    // own picking. A drag (orbit / pan) is left alone.
    const handleClick = (event) => {
      if (event.target !== dom) return;
      const moved =
        downAt &&
        Math.hypot(event.clientX - downAt.x, event.clientY - downAt.y) >
          CLICK_MOVE_TOLERANCE_PX;
      downAt = null;
      if (moved || event.button !== 0) return;
      event.stopPropagation();
      event.preventDefault();
      if (!stateRef.current.grabbed) {
        grab(event);
        return;
      }
      const value = getOffsetAt(event);
      commit(value ?? stateRef.current.liveOffset);
    };

    const handleKeyDown = (event) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      event.preventDefault();
      cancel();
    };

    const host = dom.parentElement ?? dom;
    dom.addEventListener("pointerdown", handlePointerDown);
    dom.addEventListener("pointermove", handlePointerMove);
    host.addEventListener("click", handleClick, true);
    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      dom.removeEventListener("pointerdown", handlePointerDown);
      dom.removeEventListener("pointermove", handlePointerMove);
      host.removeEventListener("click", handleClick, true);
      window.removeEventListener("keydown", handleKeyDown, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, zoneId, baseMapId]);

  // handlers

  function handleDraftCommit() {
    if (draft == null) return;
    const value = Number(String(draft).replace(",", "."));
    setDraft(null);
    if (Number.isFinite(value)) commit(value);
  }

  // render

  if (!active) return null;

  return (
    <Paper
      elevation={3}
      sx={{
        position: "absolute",
        bottom: 16,
        left: "50%",
        transform: "translateX(-50%)",
        px: 1,
        py: 0.5,
        borderRadius: "10px",
        zIndex: 10,
      }}
    >
      <Stack direction="row" spacing={1} alignItems="center">
        <Typography sx={{ fontSize: 13, fontWeight: 500, px: 0.5 }}>
          {titleS}
        </Typography>
        <InputBase
          value={draft ?? String(liveOffset)}
          onChange={(e) => setDraft(e.target.value)}
          onFocus={(e) => e.target.select()}
          onKeyDown={(e) => {
            if (e.key === "Escape") return;
            e.stopPropagation();
            if (e.key === "Enter") handleDraftCommit();
          }}
          inputProps={{ inputMode: "decimal", "aria-label": titleS }}
          sx={{
            width: 80,
            fontSize: 13,
            px: 0.75,
            border: "1px solid",
            borderColor: "divider",
            borderRadius: 1,
          }}
        />
        <Typography sx={{ fontSize: 12, color: "text.secondary" }}>
          {unitS}
        </Typography>
        <Typography sx={{ fontSize: 12, color: "text.secondary" }}>
          {grabbed ? dropHelperS : grabHelperS}
        </Typography>
        <Tooltip title={closeS}>
          <IconButton size="small" onClick={cancel}>
            <CloseIcon sx={{ fontSize: 18 }} />
          </IconButton>
        </Tooltip>
      </Stack>
    </Paper>
  );
}
