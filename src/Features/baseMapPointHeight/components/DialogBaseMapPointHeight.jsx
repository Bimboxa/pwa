import { useEffect, useState } from "react";

import { useDispatch, useSelector, useStore } from "react-redux";

import { setBaseMapPointHeightPick } from "Features/baseMaps/baseMapsSlice";
import { setToaster } from "Features/layout/layoutSlice";

import {
  Button,
  DialogActions,
  DialogContent,
  InputAdornment,
  TextField,
} from "@mui/material";

import DialogGeneric from "Features/layout/components/DialogGeneric";

import setBaseMapPointHeightService from "../services/setBaseMapPointHeightService";
import { stopBaseMapPointHeightPicking } from "../utils/baseMapPointHeightPicking";

function formatAltitude(value) {
  if (!Number.isFinite(value)) return "";
  const rounded = Math.round(value * 1000) / 1000;
  return String(rounded === 0 ? 0 : rounded).replace(".", ",");
}

function parseAltitude(text) {
  const trimmed = String(text ?? "")
    .trim()
    .replace(",", ".");
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

// Dialog of the « Altitude d'un point du fond de plan » command: asks for the
// absolute altitude (m) of the picked point; « Enregistrer » translates the
// base map vertically to bring the point there, then exits the command.
// Closing without saving keeps the command armed. Mounted once, app-wide.
export default function DialogBaseMapPointHeight() {
  const dispatch = useDispatch();
  const store = useStore();

  // strings

  const title = "Altitude du point";
  const label = "Altitude absolue (Z)";
  const cancelS = "Annuler";
  const saveS = "Enregistrer";

  // data

  const pick = useSelector((s) => s.baseMaps.baseMapPointHeightPick);

  // state

  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (pick) setText(formatAltitude(pick.worldY));
  }, [pick]);

  // helpers

  const open = Boolean(pick);
  const altitude = parseAltitude(text);
  const canSave = open && altitude !== null && !saving;

  // handlers

  function handleClose() {
    if (saving) return;
    dispatch(setBaseMapPointHeightPick(null));
  }

  async function handleSave() {
    if (!canSave) return;
    setSaving(true);
    try {
      await setBaseMapPointHeightService({
        baseMapId: pick.baseMapId,
        worldY: pick.worldY,
        altitude,
        dispatch,
      });
      stopBaseMapPointHeightPicking(dispatch, store.getState());
    } catch (error) {
      console.error("[baseMapPointHeight] save failed", error);
      dispatch(
        setToaster({ message: "Enregistrement impossible", isError: true })
      );
    } finally {
      setSaving(false);
    }
  }

  function handleKeyDown(e) {
    // The editors listen to the keyboard on window: keep the typing here.
    if (e.key !== "Escape") e.stopPropagation();
    if (e.key === "Enter") {
      e.preventDefault();
      handleSave();
    }
  }

  // render

  return (
    <DialogGeneric title={title} open={open} onClose={handleClose} width={320}>
      <DialogContent>
        <TextField
          autoFocus
          fullWidth
          size="small"
          label={label}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={(e) => e.target.select()}
          error={text !== "" && altitude === null}
          sx={{ mt: 1 }}
          slotProps={{
            htmlInput: { inputMode: "decimal" },
            input: {
              endAdornment: <InputAdornment position="end">m</InputAdornment>,
            },
          }}
        />
      </DialogContent>
      <DialogActions>
        <Button onClick={handleClose} disabled={saving}>
          {cancelS}
        </Button>
        <Button variant="contained" onClick={handleSave} disabled={!canSave}>
          {saveS}
        </Button>
      </DialogActions>
    </DialogGeneric>
  );
}
