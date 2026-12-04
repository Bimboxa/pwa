import { useEffect, useMemo, useState } from "react";
import { useSelector } from "react-redux";

import {
  Alert,
  Box,
  Button,
  Checkbox,
  DialogActions,
  Divider,
  IconButton,
  Stack,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import { AutoAwesome, Close } from "@mui/icons-material";

import DialogGeneric from "Features/layout/components/DialogGeneric";
import AnnotationTemplateIcon from "Features/annotations/components/AnnotationTemplateIcon";
import FieldPromptIaContext from "Features/promptIa/components/FieldPromptIaContext";
import ListPromptIaFiles from "Features/promptIa/components/ListPromptIaFiles";

import useAnnotationTemplates from "Features/annotations/hooks/useAnnotationTemplates";
import useAnnotationTemplateGroups from "Features/annotations/hooks/useAnnotationTemplateGroups";
import useAnnotationSpriteImage from "Features/annotations/hooks/useAnnotationSpriteImage";
import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";
import useAssistantRelayConfig from "Features/assistantRelay/hooks/useAssistantRelayConfig";

import buildAnnotationTemplateGroupItems from "Features/annotations/utils/buildAnnotationTemplateGroupItems";
import {
  isChatImageFile,
  MAX_CHAT_IMAGES,
} from "Features/chat/utils/prepareChatImage";
import { MAX_CHAT_PDFS } from "Features/chat/utils/chatAttachments";
import testIsPdf from "Features/pdf/utils/testIsPdf";

import useReasoningLevels from "../hooks/useReasoningLevels";
import useLaunchAiSession from "../hooks/useLaunchAiSession";
import { AUTO_DETECT_DESCRIPTION_MAX_LENGTH } from "../utils/buildAutoDetectMessage";
import getDefaultAiSessionName from "../utils/getDefaultAiSessionName";

const ATTACH_ACCEPT = ".pdf,application/pdf,image/png,image/jpeg,image/webp";
// One text for both uses: extra guidance for the listing's templates, and
// the description of the other objects to detect (relay limit: 4000).
const CONTEXT_MAX_LENGTH = AUTO_DETECT_DESCRIPTION_MAX_LENGTH;

// Launch dialog of a "Détection auto" session on a listing: what to look for
// (the listing's templates, checked by default when visible in the popper;
// optionally other objects the AI defines itself), ONE context zone (text +
// files) serving both, the session name and the model. Launching closes the dialog: the
// session is followed in the "IA" right-panel tool.
export default function DialogAutoDetection({ open, onClose, listing }) {
  // strings

  const captionS = "Détection auto";
  const nameS = "Nom de la session";
  const loadingS = "Chargement…";
  const contextTitleS = "Contexte pour l'IA";
  const contextS = "Précisions, consignes de repérage… (facultatif)";
  const contextRequiredS =
    "Décrivez les autres objets à repérer (exemple : les trop-pleins, les lanterneaux…) et ajoutez vos précisions.";
  const contextHintS = "Glissez-déposez un PDF ou une image";
  const templatesS = "Gabarits à repérer";
  const noTemplateS = "Cette liste ne contient aucun gabarit.";
  const autonomousS = "Détecter d'autres types d'objets";
  const autonomousHelpS =
    "L'IA définit elle-même les gabarits manquants à partir du contexte ci-dessous et les crée dans le groupe « IA » de la liste.";
  const cancelS = "Annuler";
  const launchS = "Lancer la détection";
  const noBaseMapS = "Ouvrez un fond de plan avant de lancer la détection.";
  const notCalibratedS =
    "Calibrez le fond de plan (échelle) avant de lancer le repérage automatique.";
  const relayOffS = "Le serveur IA n'est pas configuré pour ce Krto.";
  const nothingS =
    "Cochez au moins un gabarit, ou activez la détection d'autres types d'objets.";
  const descriptionRequiredS =
    "Décrivez dans le contexte les autres objets à repérer.";

  // data

  const baseMap = useMainBaseMap();
  const relayConfig = useAssistantRelayConfig();
  const relayReady = Boolean(relayConfig?.enabled && relayConfig?.relayBaseUrl);
  const templates = useAnnotationTemplates({
    filterByListingId: listing?.id,
    sortByOrder: true,
    skip: !open || !listing?.id,
  });
  const groups = useAnnotationTemplateGroups(open ? listing?.id : null);
  const spriteImage = useAnnotationSpriteImage();
  const {
    levels,
    loading: levelsLoading,
    error: levelsError,
  } = useReasoningLevels({ enabled: open && relayReady });
  const savedLevelId = useSelector((s) => s.chat.reasoningLevelId);
  const launchAiSession = useLaunchAiSession();

  // state

  const [name, setName] = useState("");
  const [levelId, setLevelId] = useState("");
  const [context, setContext] = useState("");
  const [checkedById, setCheckedById] = useState(null);
  const [autonomous, setAutonomous] = useState(false);
  const [files, setFiles] = useState([]);
  const [fileError, setFileError] = useState(null);
  const [launching, setLaunching] = useState(false);
  const [launchError, setLaunchError] = useState(null);

  // effect - defaults, each time the dialog opens on a listing

  const listingId = listing?.id;
  useEffect(() => {
    if (!open) return;
    setContext(
      (listing?.promptIaInstructions ?? "").slice(0, CONTEXT_MAX_LENGTH)
    );
    setCheckedById(null);
    setAutonomous(false);
    setFiles([]);
    setFileError(null);
    setLaunchError(null);
  }, [open, listingId]);

  // effect - default name "<base map> • <listing>" (the base map may resolve
  // after the dialog opens)

  const baseMapId = baseMap?.id;
  useEffect(() => {
    if (!open) return;
    setName(getDefaultAiSessionName({ baseMap, listing }));
  }, [open, listingId, baseMapId]);

  // effect - checked templates = the ones visible in the popper

  const templatesLoaded = Boolean(templates);
  useEffect(() => {
    if (!open || !templatesLoaded || checkedById) return;
    setCheckedById(
      Object.fromEntries((templates ?? []).map((t) => [t.id, !t.hidden]))
    );
  }, [open, templatesLoaded, checkedById]);

  // effect - default level

  useEffect(() => {
    if (!open || !levels.length) return;
    if (levels.some((l) => l.id === levelId)) return;
    const initial =
      levels.find((l) => l.id === savedLevelId) ??
      levels.find((l) => l.isDefault) ??
      levels[0];
    setLevelId(initial?.id ?? "");
  }, [open, levels, levelId, savedLevelId]);

  // helpers

  const items = useMemo(
    () =>
      buildAnnotationTemplateGroupItems(templates ?? [], groups, {
        includeEmptyGroups: false,
      }).filter((item) => !item.isGroupEnd),
    [templates, groups]
  );
  const checked = checkedById ?? {};
  const checkedIds = (templates ?? [])
    .filter((t) => checked[t.id])
    .map((t) => t.id);
  const meterByPx = baseMap?.getMeterByPx?.() ?? baseMap?.meterByPx ?? null;
  const level = levels.find((l) => l.id === levelId) ?? null;

  const blockingS = !relayReady
    ? relayOffS
    : !baseMap?.id
      ? noBaseMapS
      : !(meterByPx > 0)
        ? notCalibratedS
        : null;
  const invalidS =
    !checkedIds.length && !autonomous
      ? nothingS
      : autonomous && !context.trim()
        ? descriptionRequiredS
        : null;
  const canLaunch = !blockingS && !invalidS && !launching;

  const fileItems = files.map((file, index) => ({
    key: String(index),
    label: file.name,
    sizeBytes: file.size,
  }));

  // handlers

  function handleToggleTemplate(id) {
    setCheckedById((prev) => ({ ...prev, [id]: !prev?.[id] }));
  }

  function handleToggleGroup(group) {
    const allChecked = group.templates.every((t) => checked[t.id]);
    setCheckedById((prev) => ({
      ...prev,
      ...Object.fromEntries(group.templates.map((t) => [t.id, !allChecked])),
    }));
  }

  function handleFiles(added) {
    const next = [...files];
    let error = null;
    for (const file of Array.from(added ?? [])) {
      const isImage = isChatImageFile(file);
      if (!isImage && !testIsPdf(file) && !/\.pdf$/i.test(file.name ?? "")) {
        error = "Seuls les PDF et les images (PNG, JPEG, WebP) sont acceptés.";
        continue;
      }
      const sameKind = next.filter((f) => isChatImageFile(f) === isImage);
      const max = isImage ? MAX_CHAT_IMAGES : MAX_CHAT_PDFS;
      if (sameKind.length >= max) {
        error = `${MAX_CHAT_PDFS} PDF et ${MAX_CHAT_IMAGES} images au maximum.`;
        continue;
      }
      next.push(file);
    }
    setFiles(next);
    setFileError(error);
  }

  function handleRemoveFile(key) {
    setFiles((list) => list.filter((_, index) => String(index) !== key));
    setFileError(null);
  }

  async function handleLaunch() {
    if (!canLaunch) return;
    setLaunching(true);
    setLaunchError(null);
    try {
      await launchAiSession({
        name,
        listing,
        baseMap,
        level,
        templateIds: checkedIds,
        // The single context text is the description of the other objects
        // when their detection is on, plain guidance otherwise.
        instructions: autonomous ? "" : context,
        autonomous,
        autonomousDescription: autonomous ? context : "",
        files,
      });
      onClose();
    } catch (e) {
      setLaunchError(e?.message ?? "Le lancement a échoué.");
    } finally {
      setLaunching(false);
    }
  }

  // render

  return (
    <DialogGeneric open={open} onClose={onClose} width={600}>
      <Box
        onKeyDown={(e) => e.stopPropagation()}
        sx={{ display: "flex", flexDirection: "column", minHeight: 0 }}
      >
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 1,
            px: 2,
            py: 1.5,
          }}
        >
          <AutoAwesome sx={{ fontSize: 20, color: "secondary.main" }} />
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ display: "block", textTransform: "uppercase" }}
            >
              {captionS}
            </Typography>
            <Typography variant="h6" noWrap>
              {listing?.name}
            </Typography>
          </Box>
          <IconButton size="small" onClick={onClose} aria-label={cancelS}>
            <Close fontSize="small" />
          </IconButton>
        </Box>
        <Divider />

        <Stack
          spacing={2}
          sx={{ px: 2, py: 2, overflowY: "auto", maxHeight: "70vh" }}
        >
          {Boolean(blockingS) && <Alert severity="warning">{blockingS}</Alert>}

          <Box sx={{ display: "flex", alignItems: "flex-start", gap: 1.5 }}>
            <TextField
              size="small"
              label={nameS}
              value={name}
              onChange={(e) => setName(e.target.value)}
              inputProps={{ maxLength: 120 }}
              sx={{ flex: 1 }}
            />
            <Box sx={{ flexShrink: 0 }}>
              <ToggleButtonGroup
                exclusive
                size="small"
                color="primary"
                value={levelId}
                onChange={(_, id) => id && setLevelId(id)}
                disabled={!levels.length}
                sx={{ height: 40 }}
              >
                {levels.map((l) => (
                  <ToggleButton
                    key={l.id}
                    value={l.id}
                    sx={{ px: 1.5, textTransform: "none" }}
                  >
                    {l.label ?? l.id}
                  </ToggleButton>
                ))}
              </ToggleButtonGroup>
              <Typography
                variant="caption"
                color={levelsError ? "error" : "text.secondary"}
                sx={{ display: "block", mt: 0.5, textAlign: "center" }}
              >
                {levelsError ??
                  (levelsLoading ? loadingS : (level?.model ?? ""))}
              </Typography>
            </Box>
          </Box>

          <Box>
            <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
              {templatesS}
            </Typography>
            <Box
              sx={{
                border: "1px solid",
                borderColor: "divider",
                borderRadius: 1,
                overflow: "hidden",
              }}
            >
              <Box sx={{ maxHeight: 260, overflowY: "auto", py: 0.5 }}>
                {templatesLoaded && items.length === 0 && (
                  <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ px: 1.5, py: 1 }}
                  >
                    {noTemplateS}
                  </Typography>
                )}
                {items.map((item) =>
                  item.isGroupHeader ? (
                    <Box
                      key={item.id}
                      onClick={() => handleToggleGroup(item)}
                      sx={{
                        display: "flex",
                        alignItems: "center",
                        minHeight: 32,
                        pl: 0.5,
                        pr: 1.5,
                        cursor: "pointer",
                        "&:hover": { bgcolor: "action.hover" },
                      }}
                    >
                      <Checkbox
                        size="small"
                        sx={{ p: 0.5 }}
                        checked={item.templates.every((t) => checked[t.id])}
                        indeterminate={
                          item.templates.some((t) => checked[t.id]) &&
                          !item.templates.every((t) => checked[t.id])
                        }
                      />
                      <Typography
                        variant="caption"
                        color="text.secondary"
                        noWrap
                        sx={{ ml: 0.5, fontWeight: 600 }}
                      >
                        {item.groupLabel}
                      </Typography>
                    </Box>
                  ) : (
                    <Box
                      key={item.id}
                      onClick={() => handleToggleTemplate(item.id)}
                      sx={{
                        display: "flex",
                        alignItems: "center",
                        gap: 1,
                        minHeight: 32,
                        pl: item.groupLabel?.trim() ? 2.5 : 0.5,
                        pr: 1.5,
                        cursor: "pointer",
                        opacity: checked[item.id] ? 1 : 0.55,
                        "&:hover": { bgcolor: "action.hover" },
                      }}
                    >
                      <Checkbox
                        size="small"
                        sx={{ p: 0.5 }}
                        checked={Boolean(checked[item.id])}
                      />
                      <AnnotationTemplateIcon
                        template={item}
                        spriteImage={spriteImage}
                        size={18}
                        use3D={false}
                      />
                      <Typography variant="body2" noWrap sx={{ minWidth: 0 }}>
                        {item.label}
                      </Typography>
                    </Box>
                  )
                )}
              </Box>
              <Divider />
              <Box
                onClick={() => setAutonomous((v) => !v)}
                sx={{
                  px: 1.5,
                  py: 1,
                  cursor: "pointer",
                  bgcolor: autonomous ? "action.selected" : "action.hover",
                }}
              >
                <Box sx={{ display: "flex", alignItems: "center" }}>
                  <Typography variant="body2" sx={{ flex: 1, minWidth: 0 }}>
                    {autonomousS}
                  </Typography>
                  <Switch size="small" edge="end" checked={autonomous} />
                </Box>
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ display: "block" }}
                >
                  {autonomousHelpS}
                </Typography>
              </Box>
            </Box>
          </Box>

          <Box>
            <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
              {contextTitleS}
            </Typography>
            <FieldPromptIaContext
              value={context}
              onChange={setContext}
              placeholder={autonomous ? contextRequiredS : contextS}
              maxLength={CONTEXT_MAX_LENGTH}
              accept={ATTACH_ACCEPT}
              onFiles={handleFiles}
              hint={contextHintS}
              minRows={2}
            >
              <ListPromptIaFiles
                items={fileItems}
                onRemove={handleRemoveFile}
              />
            </FieldPromptIaContext>
            {Boolean(fileError) && (
              <Typography variant="caption" color="error">
                {fileError}
              </Typography>
            )}
          </Box>

          {!blockingS && Boolean(invalidS) && (
            <Alert severity="info">{invalidS}</Alert>
          )}
          {Boolean(launchError) && (
            <Alert severity="error">{launchError}</Alert>
          )}
        </Stack>

        <Divider />
        <DialogActions sx={{ px: 2, py: 1.5 }}>
          <Button variant="outlined" color="inherit" onClick={onClose}>
            {cancelS}
          </Button>
          <Button
            variant="contained"
            color="secondary"
            disabled={!canLaunch}
            onClick={handleLaunch}
          >
            {launchS}
          </Button>
        </DialogActions>
      </Box>
    </DialogGeneric>
  );
}
