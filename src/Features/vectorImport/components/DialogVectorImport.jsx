import { useEffect, useMemo, useRef, useState } from "react";
import PropTypes from "prop-types";

import {
  Alert,
  Box,
  Button,
  Checkbox,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  MenuItem,
  TextField,
  Typography,
} from "@mui/material";

import VectorDrawingPreview from "./VectorDrawingPreview";

const MAX_FILE_SIZE = 30 * 1024 * 1024;
const PARSE_TIMEOUT_MS = 30000;

// Preparation dialog shared by the vector file importers: parsing in a
// worker, name, resolution, layer filter and preview. The format-specific
// parts come from the caller: the worker, the frame, the scale fields, the
// wording (`strings`) and the creation itself (`onCreate`).
// Worker protocol: receives the file ArrayBuffer, answers `{ drawing }` or
// `{ error }`.
export default function DialogVectorImport({
  file,
  defaultName,
  strings,
  createParseWorker,
  getFrame,
  onDrawingParsed,
  scaleFields = null,
  scaleIsValid,
  extraSection = null,
  previewProps = null,
  onCreate,
  onClose,
  onCreated,
}) {
  // state
  const [drawing, setDrawing] = useState(null);
  const [hiddenLayers, setHiddenLayers] = useState(new Set());
  const [name, setName] = useState(defaultName);
  const [resolution, setResolution] = useState(2400);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const creatingRef = useRef(false);
  // The caller's callbacks may change identity between renders; the parsing
  // effect must only restart for a new file.
  const callbacksRef = useRef({});
  callbacksRef.current = { createParseWorker, onDrawingParsed, strings };

  // effects
  useEffect(() => {
    const { createParseWorker, onDrawingParsed, strings } =
      callbacksRef.current;
    if (file.size > MAX_FILE_SIZE) {
      setError("Ce fichier dépasse 30 Mo. Exportez une sélection plus petite.");
      return;
    }
    const worker = createParseWorker();
    let cancelled = false;
    const timer = setTimeout(() => {
      worker.terminate();
      setError(strings.timeout);
    }, PARSE_TIMEOUT_MS);
    const stop = () => {
      clearTimeout(timer);
      worker.terminate();
    };
    worker.onmessage = ({ data }) => {
      if (cancelled) return;
      stop();
      if (data.error) {
        setError(data.error);
        return;
      }
      setDrawing(data.drawing);
      setHiddenLayers(
        new Set(
          data.drawing.layers
            .filter((layer) => !layer.visible)
            .map((layer) => layer.name)
        )
      );
      onDrawingParsed?.(data.drawing);
    };
    worker.onerror = () => {
      stop();
      setError(strings.readError);
    };
    file
      .arrayBuffer()
      .then((buffer) => {
        if (!cancelled) worker.postMessage(buffer, [buffer]);
      })
      .catch(() => {
        if (!cancelled) {
          stop();
          setError(strings.openError);
        }
      });
    return () => {
      cancelled = true;
      stop();
    };
  }, [file]);

  // data
  const frameResult = useMemo(() => {
    if (!drawing) return {};
    try {
      return { frame: getFrame(drawing, resolution) };
    } catch (error) {
      return { error: error.message };
    }
  }, [drawing, resolution]);
  const frame = frameResult.frame;
  const visibleCount =
    drawing?.layers.reduce(
      (sum, layer) => sum + (hiddenLayers.has(layer.name) ? 0 : layer.count),
      0
    ) ?? 0;
  const skipped = Object.entries(drawing?.skipped ?? {});
  const warnings = Object.entries(drawing?.warnings ?? {});

  // handlers
  function toggleLayer(name) {
    setHiddenLayers((previous) => {
      const next = new Set(previous);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }

  async function handleCreate() {
    if (creatingRef.current || !frame || !scaleIsValid) return;
    creatingRef.current = true;
    setCreating(true);
    setError("");
    try {
      const baseMap = await onCreate({
        drawing,
        frame,
        hiddenLayers,
        name: name.trim(),
      });
      onCreated(baseMap);
    } catch (error) {
      setError(error.message || strings.createError);
    } finally {
      creatingRef.current = false;
      setCreating(false);
    }
  }

  // render
  return (
    <Dialog
      open
      fullWidth
      maxWidth="lg"
      onClose={() => {
        if (!creating) onClose();
      }}
      aria-labelledby="vector-import-dialog-title"
    >
      <DialogTitle id="vector-import-dialog-title">{strings.title}</DialogTitle>
      <DialogContent dividers>
        {(error || frameResult.error) && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error || frameResult.error}
          </Alert>
        )}
        {!drawing && !error && (
          <Box sx={{ display: "flex", alignItems: "center", gap: 2, p: 4 }}>
            <CircularProgress size={24} />
            <Typography>Lecture des calques et des géométries…</Typography>
          </Box>
        )}
        {drawing && frame && (
          <>
            <Box sx={{ display: "flex", gap: 2, flexWrap: "wrap", mb: 2 }}>
              <TextField
                label="Nom du fond de plan"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={creating}
                size="small"
                sx={{ flex: 1, minWidth: 220 }}
              />
              {scaleFields}
              <TextField
                select
                label="Résolution"
                value={resolution}
                onChange={(e) => setResolution(e.target.value)}
                disabled={creating}
                size="small"
                sx={{ minWidth: 150 }}
              >
                {[1200, 2400, 4800].map((size) => (
                  <MenuItem key={size} value={size}>
                    {size} px
                  </MenuItem>
                ))}
              </TextField>
            </Box>
            {extraSection}
            <Box
              sx={{
                display: "flex",
                flexDirection: { xs: "column", md: "row" },
                gap: 3,
                pointerEvents: creating ? "none" : "auto",
              }}
            >
              <Box sx={{ width: { xs: "100%", md: 290 }, flexShrink: 0 }}>
                <Typography variant="subtitle2">
                  Calques ({drawing.layers.length})
                </Typography>
                <Box sx={{ display: "flex", gap: 1, mb: 1 }}>
                  <Button
                    size="small"
                    disabled={creating}
                    onClick={() => setHiddenLayers(new Set())}
                  >
                    Tout afficher
                  </Button>
                  <Button
                    size="small"
                    disabled={creating}
                    onClick={() =>
                      setHiddenLayers(
                        new Set(drawing.layers.map((layer) => layer.name))
                      )
                    }
                  >
                    Tout masquer
                  </Button>
                </Box>
                <Box sx={{ maxHeight: 380, overflowY: "auto" }}>
                  {drawing.layers.map((layer) => (
                    <Box
                      key={layer.name}
                      sx={{ display: "flex", alignItems: "center", gap: 1 }}
                    >
                      <Box
                        sx={{
                          width: 12,
                          height: 12,
                          flexShrink: 0,
                          bgcolor: layer.color,
                          border: 1,
                          borderColor: "divider",
                        }}
                      />
                      <FormControlLabel
                        sx={{ m: 0, minWidth: 0 }}
                        control={
                          <Checkbox
                            size="small"
                            checked={!hiddenLayers.has(layer.name)}
                            disabled={creating}
                            onChange={() => toggleLayer(layer.name)}
                          />
                        }
                        label={
                          <Typography
                            variant="body2"
                            sx={{ overflowWrap: "anywhere" }}
                          >
                            {layer.name} ({layer.count})
                          </Typography>
                        }
                      />
                    </Box>
                  ))}
                </Box>
                <Typography variant="caption" color="text.secondary">
                  Les calques masqués sont conservés et pourront être réaffichés
                  après l’import.
                </Typography>
              </Box>
              <VectorDrawingPreview
                drawing={drawing}
                frame={frame}
                hiddenLayers={hiddenLayers}
                ariaLabel={strings.previewAria}
                {...previewProps}
              />
            </Box>
            <Alert severity="info" sx={{ mt: 2 }}>
              {drawing.objects.length} objets vectoriels, dont {visibleCount}{" "}
              visibles. Ils seront rattachés au fond de plan (aucune liste
              d’annotations créée) : un bouton de la liste des fonds de plan
              permet de les afficher ou de les masquer par-dessus l’image du
              rendu visible.
            </Alert>
            {(skipped.length > 0 ||
              warnings.length > 0 ||
              drawing.curvedCount > 0) && (
              <Alert severity="warning" sx={{ mt: 1 }}>
                {drawing.curvedCount > 0 &&
                  `${drawing.curvedCount} courbes seront approchées par des polylignes. `}
                {skipped.length > 0 &&
                  `Objets non importés : ${skipped.map(([type, count]) => `${type} (${count})`).join(", ")}. `}
                {warnings
                  .map(([message, count]) => `${message} (${count}). `)
                  .join("")}
              </Alert>
            )}
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ display: "block", mt: 1 }}
            >
              {strings.footnote}
            </Typography>
          </>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={creating}>
          Annuler
        </Button>
        <Button
          variant="contained"
          onClick={handleCreate}
          disabled={
            creating || !drawing || !frame || !scaleIsValid || !name.trim()
          }
          startIcon={
            creating ? (
              <CircularProgress size={18} color="inherit" />
            ) : undefined
          }
        >
          {creating ? "Création…" : "Créer le fond de plan"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

DialogVectorImport.propTypes = {
  file: PropTypes.object.isRequired,
  defaultName: PropTypes.string.isRequired,
  strings: PropTypes.shape({
    title: PropTypes.string.isRequired,
    timeout: PropTypes.string.isRequired,
    readError: PropTypes.string.isRequired,
    openError: PropTypes.string.isRequired,
    createError: PropTypes.string.isRequired,
    footnote: PropTypes.string.isRequired,
    previewAria: PropTypes.string,
  }).isRequired,
  createParseWorker: PropTypes.func.isRequired,
  getFrame: PropTypes.func.isRequired,
  onDrawingParsed: PropTypes.func,
  scaleFields: PropTypes.node,
  scaleIsValid: PropTypes.bool.isRequired,
  extraSection: PropTypes.node,
  previewProps: PropTypes.object,
  onCreate: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
  onCreated: PropTypes.func.isRequired,
};
