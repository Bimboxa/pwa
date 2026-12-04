import { useEffect, useRef, useState } from "react";
import { useSelector } from "react-redux";
import PropTypes from "prop-types";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Divider,
  FormControlLabel,
  Stack,
  Typography,
} from "@mui/material";

import useDetailBaseMaps from "Features/baseMaps/hooks/useDetailBaseMaps";
import DialogSelectPdfResource from "Features/resources/components/DialogSelectPdfResource";
import useAnnotationTemplates from "Features/annotations/hooks/useAnnotationTemplates";
import useAnnotationsV2 from "Features/annotations/hooks/useAnnotationsV2";
import { getVisibleListingTemplates } from "Features/chat/utils/buildAutoDetectionContext";
import useListingById from "Features/listings/hooks/useListingById";
import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";

import ActionsPromptIaSteps from "./ActionsPromptIaSteps";
import FieldPromptIaContext from "./FieldPromptIaContext";
import FieldPromptIaResultJson from "./FieldPromptIaResultJson";
import ListPromptIaFiles from "./ListPromptIaFiles";
import SectionPromptIaZipDownload from "./SectionPromptIaZipDownload";
import StepperPromptIa from "./StepperPromptIa";

import PROMPT_IA_STEPS from "../utils/promptIaSteps";

import useApplyPromptIaOutput from "../hooks/useApplyPromptIaOutput";
import usePromptIaAttachments from "../hooks/usePromptIaAttachments";
import buildPromptIaZip from "../services/buildPromptIaZip";
import {
  getPromptIaAttachmentKind,
  getPromptIaAttachmentRejection,
  PROMPT_IA_ATTACH_ACCEPT,
} from "../utils/promptIaAttachmentTypes";

const PREPARE_DEBOUNCE_MS = 300;
const DESCRIPTION_MAX_LENGTH = 4000;

// Project resources the zip may carry (same rule as the dropped files).
const isAttachableResource = (resource) =>
  getPromptIaAttachmentRejection({
    name: resource.name,
    type: resource.fileMime,
  }) === null;

function plural(n, one, many) {
  return `${n} ${n > 1 ? many : one}`;
}

/**
 * « Prompt IA » flow: prepares a self-contained zip (instructions + plan) for
 * an external AI chat, and applies the result the chat gives back. No relay.
 * Three steps: context (what to detect, attachments — PDF, pictures, DXF /
 * IFC sources), zip, result (the pasted JSON or the returned zip is
 * previewed, then imported on confirmation).
 *
 * Targets the listing `listingId` on the displayed base map. Mounted by the
 * Chat overlay (ChatPromptIaButton, selected listing) and by the "Détection
 * auto" dialog (DialogAutoDetection, Prompt IA mode, where
 * `initialDescription` carries the listing's AI instructions). Only mounted while open: the state
 * starts fresh on each opening.
 *
 * `hideHeader`: no close button / title / subtitle (the host dialog shows
 * them), only the stepper. `templatesOnly`: the mode is locked to the
 * detection from the listing's templates (no mode checkboxes) — the context
 * step keeps the description and the attachments. `compact`: ONE page, no
 * stepper — the prompt (context + zip download) then the result below it.
 * `onCreated(result)`: called once the result is applied (the dialog closes
 * on it).
 */
export default function PromptIaFlow({
  listingId,
  initialDescription = "",
  onClose,
  closeLabel = "Fermer",
  hideHeader = false,
  templatesOnly = false,
  compact = false,
  onCreated,
  sx,
}) {
  const baseMap = useMainBaseMap();
  const templates = useAnnotationTemplates();
  const listing = useListingById(listingId);
  const projectId = useSelector((s) => s.projects.selectedProjectId);
  const annotations = useAnnotationsV2({
    caller: "PromptIaFlow",
    enabled: Boolean(baseMap?.id && listingId),
    filterByMainBaseMap: true,
    filterByListingId: listingId,
    filterBySelectedScope: true,
  });
  const hasVisibleTemplates =
    getVisibleListingTemplates(templates, listingId).length > 0;
  const calibrated = (baseMap?.getMeterByPx?.() ?? baseMap?.meterByPx) > 0;
  // Scan base map (« Scène 3D »): its height map goes into the zip.
  const isScan = Boolean(baseMap?.scene3d?.sceneId);

  const [step, setStep] = useState(0);
  const [fromTemplates, setFromTemplates] = useState(true);
  const [free, setFree] = useState(false);
  const [details, setDetails] = useState(false);
  // templates deduced from the articles of an attached DPGF
  const [fromDpgf, setFromDpgf] = useState(false);
  // high-definition tiles of the plan in the zip (heavier zip)
  const [zooms, setZooms] = useState(false);
  const [description, setDescription] = useState(initialDescription);
  const [attachErrors, setAttachErrors] = useState([]);
  const [attaching, setAttaching] = useState(false);
  const [openResources, setOpenResources] = useState(false);
  const [building, setBuilding] = useState(false);
  const [buildError, setBuildError] = useState(null);
  const [built, setBuilt] = useState(null);
  const [pasted, setPasted] = useState("");
  const [resultFile, setResultFile] = useState(null);
  const [preparing, setPreparing] = useState(false);
  const [prepared, setPrepared] = useState(null);
  const [dropWarning, setDropWarning] = useState(null);
  const requestRef = useRef(0);
  const timerRef = useRef(null);

  const { prepare, apply, undo, busy, error, lastResult, clearError } =
    useApplyPromptIaOutput({ listingId });
  const { attachments, attachFiles, attachExisting, detach, loadFiles } =
    usePromptIaAttachments();
  const detailBaseMaps = useDetailBaseMaps();
  const hasPdfAttachment = attachments.some((a) => a.isPdf && a.hasFile);
  // DXF / IFC sources: the model creates a base map and a listing per source
  const hasCadAttachment = attachments.some(
    (a) =>
      a.hasFile &&
      ["DXF", "IFC"].includes(getPromptIaAttachmentKind(a.resource.name))
  );

  // Default the templates box to what the list offers, once known (the flow
  // is only mounted while open). Locked mode keeps the templates box: the
  // warning below asks for templates instead.
  useEffect(() => {
    if (templatesOnly) return;
    if (!hasVisibleTemplates && fromTemplates && !free && !details) {
      setFromTemplates(false);
      setFree(true);
    }
  }, []);

  const hasAttachment = attachments.some((a) => a.hasFile);
  // With a DPGF the listing may start empty: its templates come from the
  // articles, the existing ones (if any) are reused.
  const useTemplates = fromTemplates && (hasVisibleTemplates || !fromDpgf);
  const valid =
    (useTemplates || free || details || fromDpgf) &&
    (!useTemplates || hasVisibleTemplates) &&
    (!free || Boolean(description.trim())) &&
    (!details || hasPdfAttachment) &&
    (!fromDpgf || hasAttachment);
  // Only the detection needs the scale (thicknesses in centimetres): a
  // carnet de détails alone places bubbles, whatever the calibration.
  const needsScale = useTemplates || free || fromDpgf;
  const canDownload =
    valid &&
    (calibrated || !needsScale) &&
    Boolean(baseMap?.id && listingId) &&
    !building &&
    !attaching;

  // The preview only holds for the base map / listing it was read against.
  const previewStale =
    Boolean(prepared) &&
    (prepared.listingId !== listingId || prepared.baseMapId !== baseMap?.id);
  const preview = prepared && !previewStale ? prepared.preview : null;
  const canCreate = Boolean(preview) && !busy && !preparing;

  const attachmentItems = attachments.map(({ resource, hasFile }) => ({
    key: resource.id,
    label: resource.name,
    sizeBytes: resource.fileSize,
    warning: hasFile ? null : "fichier absent",
  }));

  const descriptionPlaceholder = free
    ? "Que faut-il repérer ? Exemple : repérer les portes, les fenêtres et les poteaux…"
    : details
      ? "Que faut-il repérer ? Facultatif. Exemple : repérer les acrotères et les relevés d’étanchéité, un détail par type…"
      : "Précisions (facultatif). Exemple : ne traiter que la zone nord du plan…";

  // steps: context → zip → result; compact shows everything on one page
  const steps = PROMPT_IA_STEPS;
  const zipStep = 1;
  const resultStep = steps.length - 1;
  const completed = [valid, Boolean(built), Boolean(lastResult)];
  const showContext = compact || step === 0;
  const showResult = compact || step === resultStep;

  const previewChips = preview
    ? [
        plural(preview.annotations, "annotation", "annotations"),
        ...(preview.newTemplates > 0
          ? [plural(preview.newTemplates, "modèle à créer", "modèles à créer")]
          : []),
        ...(preview.reusedTemplates > 0
          ? [
              plural(
                preview.reusedTemplates,
                "modèle existant",
                "modèles existants"
              ),
            ]
          : []),
        ...(preview.newBaseMaps > 0
          ? [
              plural(
                preview.newBaseMaps,
                "fond de détail à créer",
                "fonds de détail à créer"
              ),
            ]
          : []),
        ...(preview.reusedBaseMaps > 0
          ? [
              plural(
                preview.reusedBaseMaps,
                "fond de détail réutilisé",
                "fonds de détail réutilisés"
              ),
            ]
          : []),
        ...(preview.newPlanBaseMaps.length > 0
          ? [
              plural(
                preview.newPlanBaseMaps.length,
                "fond de plan à créer",
                "fonds de plan à créer"
              ),
            ]
          : []),
        ...(preview.newListings.length > 0
          ? [
              plural(
                preview.newListings.length,
                "liste à créer",
                "listes à créer"
              ),
            ]
          : []),
        ...(preview.issues > 0
          ? [plural(preview.issues, "point d’attention", "points d’attention")]
          : []),
        ...(preview.offsetZones > 0
          ? [plural(preview.offsetZones, "zone décalée", "zones décalées")]
          : []),
      ]
    : [];
  const hasExtendedPreview = Boolean(
    preview &&
    (preview.newPlanBaseMaps.length ||
      preview.newListings.length ||
      preview.issues)
  );

  function handleModeChange(setter) {
    return (e) => {
      setter(e.target.checked);
      setBuilt(null);
    };
  }

  function handleDescriptionChange(text) {
    setDescription(text);
    setBuilt(null);
  }

  async function handleAttachFiles(files) {
    if (!files?.length) return;
    setAttaching(true);
    try {
      const { errors } = await attachFiles(files);
      setAttachErrors(errors);
      setBuilt(null);
    } finally {
      setAttaching(false);
    }
  }

  function handleDetach(resourceId) {
    const attachment = attachments.find((a) => a.resource.id === resourceId);
    if (!attachment) return;
    detach(attachment.resource);
    setBuilt(null);
  }

  function handleDrop(e) {
    // Never let the panel underneath take the files: on the context step
    // they are attachments wherever they land.
    e.preventDefault();
    e.stopPropagation();
    if (showContext) handleAttachFiles(e.dataTransfer?.files);
  }

  function handleDragOver(e) {
    e.preventDefault();
    e.stopPropagation();
  }

  async function handleSelectResource(resource) {
    const ok = await attachExisting(resource);
    if (!ok) return false;
    setBuilt(null);
    setOpenResources(false);
    return true;
  }

  async function download() {
    if (!canDownload) return;
    setBuilding(true);
    setBuildError(null);
    try {
      const result = await buildPromptIaZip({
        baseMap,
        projectId,
        listing: { id: listingId, name: listing?.name },
        templates,
        annotations,
        mode: {
          fromTemplates: useTemplates,
          free,
          details,
          fromDpgf,
          description: description.trim(),
        },
        attachments: await loadFiles(),
        detailBaseMaps: detailBaseMaps ?? [],
        zooms,
      });
      setBuilt(result);
    } catch (err) {
      console.error("[promptIa] zip failed", err);
      setBuildError(err?.message ?? String(err));
    } finally {
      setBuilding(false);
    }
  }

  // The pasted JSON / dropped file is only read here: nothing is written
  // before the user confirms the preview. `source` = text, or a File (.json,
  // .txt, or the zip the model returned).
  function readResult(source, delay) {
    setPrepared(null);
    if (error) clearError();
    clearTimeout(timerRef.current);
    const request = ++requestRef.current;
    const empty = typeof source === "string" ? !source.trim() : !source;
    if (empty) {
      setPreparing(false);
      return;
    }
    setPreparing(true);
    timerRef.current = setTimeout(async () => {
      const outcome = await prepare(source);
      // a newer input took over
      if (request !== requestRef.current) return;
      setPreparing(false);
      setPrepared(outcome.ok ? outcome.prepared : null);
    }, delay);
  }

  function handleResultChange(text) {
    setPasted(text);
    readResult(text, PREPARE_DEBOUNCE_MS);
  }

  function handleResultFile(file) {
    setResultFile(file);
    setPasted("");
    readResult(file, 0);
  }

  async function handleCreate() {
    if (!canCreate) return;
    const outcome = await apply(prepared);
    if (!outcome.ok) return;
    requestRef.current += 1;
    setPasted("");
    setResultFile(null);
    setPrepared(null);
    setDropWarning(
      outcome.result.droppedCount
        ? `${plural(outcome.result.droppedCount, "annotation écartée", "annotations écartées")} (hors du cadre du fond).`
        : null
    );
    onCreated?.(outcome.result);
  }

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const created = lastResult
    ? `${plural(lastResult.placedIds.length, "annotation", "annotations")} et ${plural(
        lastResult.createdTemplateIds.length +
          lastResult.reusedTemplateIds.length,
        "modèle",
        "modèles"
      )}${
        lastResult.reusedTemplateIds.length
          ? ` (${lastResult.reusedTemplateIds.length} existant${lastResult.reusedTemplateIds.length > 1 ? "s" : ""})`
          : ""
      }${
        lastResult.createdListingIds.length
          ? ""
          : ` dans « ${listing?.name ?? "la liste courante"} »`
      }`
    : null;
  const extendedSummary = lastResult
    ? [
        lastResult.createdPlanBaseMapIds.length &&
          plural(
            lastResult.createdPlanBaseMapIds.length,
            "fond de plan créé",
            "fonds de plan créés"
          ),
        lastResult.createdListingIds.length &&
          plural(
            lastResult.createdListingIds.length,
            "liste créée",
            "listes créées"
          ),
        lastResult.createdIssueIds.length &&
          `${plural(
            lastResult.createdIssueIds.length,
            "point d’attention",
            "points d’attention"
          )} dans « Points d'attention »`,
      ]
        .filter(Boolean)
        .map((part) => ` ${part}.`)
        .join("")
    : "";
  const createdBaseMaps = lastResult?.createdBaseMapIds?.length ?? 0;
  const reusedBaseMaps = lastResult?.reusedBaseMapIds?.length ?? 0;
  const baseMapsSummary =
    createdBaseMaps || reusedBaseMaps
      ? ` ${plural(createdBaseMaps, "fond de détail créé", "fonds de détail créés")}${
          reusedBaseMaps
            ? ` (${plural(reusedBaseMaps, "réutilisé", "réutilisés")})`
            : ""
        }.`
      : "";

  // Zip options, download and alerts: the zip step, or the end of the prompt
  // part of the single page in compact mode.
  const zipSection = (
    <>
      <FormControlLabel
        sx={{ alignItems: "flex-start", mr: 0 }}
        control={
          <Checkbox
            size="small"
            sx={{ py: 0.25 }}
            checked={zooms}
            onChange={handleModeChange(setZooms)}
            disabled={building}
          />
        }
        label={
          <Box>
            <Typography variant="body2">Zooms haute définition</Typography>
            <Typography variant="caption" color="text.secondary">
              Découpes agrandies du fond, pour des sommets précis. Zip plus
              lourd.
            </Typography>
          </Box>
        }
      />
      <SectionPromptIaZipDownload
        onDownload={download}
        disabled={!canDownload}
        building={building}
        built={built}
        label={compact ? "Télécharger le zip du prompt" : undefined}
      >
        {!compact && !canDownload && !building && (
          <Alert severity="info">
            Complétez l’étape « Contexte » pour préparer le zip.
          </Alert>
        )}
        {built && (
          <Alert severity={built.hasPdf ? "success" : "info"}>
            Zip prêt : {built.files.join(", ")}.
            {!built.hasPdf && built.pdfReason
              ? ` PDF source absent (${built.pdfReason}) : l’IA travaillera sur l’image.`
              : ""}
          </Alert>
        )}
        {built && zooms && (
          <Alert
            severity={
              built.zoomsReason
                ? "warning"
                : built.zoomsCount > 0
                  ? "success"
                  : "info"
            }
          >
            {built.zoomsReason
              ? `Zooms non joints : ${built.zoomsReason}`
              : built.zoomsCount > 0
                ? `${plural(built.zoomsCount, "zoom haute définition joint", "zooms haute définition joints")}.`
                : "Pas de zoom : le fond est déjà lisible à pleine résolution dans plan.png."}
          </Alert>
        )}
        {built && isScan && (
          <Alert severity={built.hasHeightMap ? "info" : "warning"}>
            {built.hasHeightMap
              ? `Relief joint : hauteurs.png (0 → ${built.heightMapZMax} m au-dessus du plan).`
              : `Relief non joint : ${built.heightMapReason ?? "relief indisponible."}`}
          </Alert>
        )}
        {buildError && <Alert severity="error">{buildError}</Alert>}
      </SectionPromptIaZipDownload>
      <Typography variant="caption" color="text.secondary">
        Le zip contient, à plat, les consignes, le plan en image, le PDF source
        s’il existe, les modèles de la liste et les pièces jointes (PDF, DXF,
        IFC…).
      </Typography>
    </>
  );

  const createButton = (
    <Button
      variant="contained"
      color="secondary"
      onClick={handleCreate}
      disabled={!canCreate}
      startIcon={busy ? <CircularProgress size={14} color="inherit" /> : null}
    >
      {hasExtendedPreview ? "Créer" : "Créer les annotations"}
    </Button>
  );

  return (
    <Box
      role="region"
      aria-label="Prompt IA"
      onDrop={handleDrop}
      onDragOver={handleDragOver}
      sx={{
        flex: 1,
        bgcolor: "background.default",
        display: "flex",
        flexDirection: "column",
        minHeight: 0,
        ...sx,
      }}
    >
      {!(compact && hideHeader) && (
        <Box
          sx={{
            px: 1.5,
            pt: hideHeader ? 2 : 1.5,
            pb: 2,
            borderBottom: "1px solid",
            borderColor: "divider",
          }}
        >
          {!hideHeader && (
            <>
              {onClose && (
                <Button size="small" color="inherit" onClick={onClose}>
                  {closeLabel}
                </Button>
              )}
              <Typography variant="h6" sx={{ mt: 1 }}>
                Prompt IA
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Faites détecter les annotations par l’outil de chat IA de votre
                choix (ChatGPT, Claude…), sans connexion au relais.
              </Typography>
            </>
          )}
          {!compact && (
            <StepperPromptIa
              activeStep={step}
              onStepChange={setStep}
              completed={completed}
              disabled={busy}
              steps={steps}
              sx={{ mt: hideHeader ? 0 : 2.5, px: 1 }}
            />
          )}
        </Box>
      )}
      <Stack spacing={1.5} sx={{ p: 2, flex: 1, overflowY: "auto" }}>
        {showContext && (
          <>
            {compact && <Typography variant="subtitle2">1 · Prompt</Typography>}
            {!templatesOnly && (
              <>
                <Typography variant="subtitle2">Que détecter ?</Typography>
                <Box>
                  <FormControlLabel
                    control={
                      <Checkbox
                        size="small"
                        checked={fromTemplates}
                        onChange={handleModeChange(setFromTemplates)}
                      />
                    }
                    label="Détection à partir des modèles de la liste"
                  />
                  <Typography variant="body2" color="text.secondary">
                    Repérer les modèles visibles de la liste courante, avec
                    leurs descriptions et les annotations déjà dessinées comme
                    exemples.
                  </Typography>
                </Box>
                <Box>
                  <FormControlLabel
                    control={
                      <Checkbox
                        size="small"
                        checked={free}
                        onChange={handleModeChange(setFree)}
                      />
                    }
                    label="Détection libre"
                  />
                  <Typography variant="body2" color="text.secondary">
                    L’IA choisit les types d’annotations et définit les nouveaux
                    modèles à partir de votre description. Ils seront créés dans
                    la liste courante.
                  </Typography>
                </Box>
                <Box>
                  <FormControlLabel
                    control={
                      <Checkbox
                        size="small"
                        checked={details}
                        onChange={handleModeChange(setDetails)}
                      />
                    }
                    label="Carnet de détails"
                  />
                  <Typography variant="body2" color="text.secondary">
                    L’IA place une pastille de détail sur le plan pour chaque
                    détail repéré et crée le fond de détail correspondant (page
                    et zone) à partir du PDF joint.
                  </Typography>
                </Box>
              </>
            )}

            <FieldPromptIaContext
              value={description}
              onChange={handleDescriptionChange}
              placeholder={descriptionPlaceholder}
              maxLength={DESCRIPTION_MAX_LENGTH}
              accept={PROMPT_IA_ATTACH_ACCEPT}
              onFiles={handleAttachFiles}
              extraAttachActions={[
                {
                  label: "Choisir une ressource",
                  onClick: () => setOpenResources(true),
                },
              ]}
              hint="Glissez-déposez un PDF, une image, un DXF ou un IFC"
              loading={attaching}
            >
              <ListPromptIaFiles
                items={attachmentItems}
                onRemove={handleDetach}
              />
            </FieldPromptIaContext>
            <Typography variant="caption" color="text.secondary">
              Joignez le PDF du carnet de détails, un plan DXF, une maquette IFC
              ou tout document utile à l’IA : 50 Mo au plus par fichier. Les
              fichiers joints sont enregistrés dans les ressources du projet.
            </Typography>
            <FormControlLabel
              sx={{ alignItems: "flex-start", mr: 0 }}
              control={
                <Checkbox
                  size="small"
                  sx={{ py: 0.25 }}
                  checked={fromDpgf}
                  onChange={handleModeChange(setFromDpgf)}
                />
              }
              label={
                <Box>
                  <Typography variant="body2">
                    Créer les modèles à partir de la DPGF jointe
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    L’IA déduit les modèles des articles de la DPGF (un modèle
                    par tracé, même s’il sert à plusieurs articles), puis
                    dessine les annotations.
                  </Typography>
                </Box>
              }
            />
            {fromDpgf && !hasAttachment && (
              <Alert severity="info">
                Joignez la DPGF (Excel, CSV ou PDF) dans le cadre ci-dessus.
              </Alert>
            )}
            {hasCadAttachment && (
              <Typography variant="caption" color="text.secondary">
                Sources DXF / IFC : l’IA crée un fond de plan et une liste
                d’annotations par source, puis un point d’attention par écart
                entre les sources. Elle renvoie alors un zip, à déposer à
                l’étape « Résultat ».
              </Typography>
            )}
            {isScan && (
              <Typography variant="caption" color="text.secondary">
                Relief du scan : la carte des hauteurs sera jointe au zip pour
                que l’IA renseigne la 3D des annotations (offsetZ, hauteur,
                pentes de toiture).
              </Typography>
            )}

            {attachErrors.map((message) => (
              <Alert
                key={message}
                severity="error"
                onClose={() =>
                  setAttachErrors((list) => list.filter((m) => m !== message))
                }
              >
                {message}
              </Alert>
            ))}
            {useTemplates && !hasVisibleTemplates && (
              <Alert severity="warning">
                Cette liste ne contient aucun modèle visible.{" "}
                {templatesOnly
                  ? "Ajoutez des modèles à la liste."
                  : "Choisissez la détection libre seule ou ajoutez des modèles."}
              </Alert>
            )}
            {free && !description.trim() && (
              <Alert severity="info">
                Détection libre : décrivez ce qu’il faut repérer.
              </Alert>
            )}
            {details && !hasPdfAttachment && (
              <Alert severity="warning">
                Joignez le PDF du carnet de détails : les fonds de détail sont
                extraits de ses pages.
              </Alert>
            )}
            {!calibrated && needsScale && (
              <Alert severity="warning">
                Ce fond de plan n’est pas calibré (échelle inconnue).
                Calibrez-le avant de préparer le zip : les épaisseurs en
                centimètres en dépendent.
              </Alert>
            )}
            {compact && <Box sx={{ pt: 1 }}>{zipSection}</Box>}
          </>
        )}

        {!compact && step === zipStep && zipSection}

        {showResult && (
          <>
            {compact && (
              <>
                <Divider sx={{ pt: 1 }} />
                <Typography variant="subtitle2">2 · Résultat</Typography>
              </>
            )}
            <FieldPromptIaResultJson
              value={pasted}
              onChange={handleResultChange}
              file={resultFile}
              onFile={handleResultFile}
              placeholder='{"version":"1.0","coordinateSpace":"image",…}'
              disabled={busy || !baseMap?.id || !listingId}
            />
            {preparing && (
              <Stack direction="row" spacing={1} alignItems="center">
                <CircularProgress size={14} />
                <Typography variant="caption" color="text.secondary">
                  Lecture du résultat…
                </Typography>
              </Stack>
            )}
            {error && <Alert severity="error">{error}</Alert>}
            {previewStale && (
              <Alert severity="warning">
                Le fond de plan ou la liste a changé : collez ou déposez à
                nouveau le résultat.
              </Alert>
            )}
            {preview && (
              <>
                <Typography variant="subtitle2" sx={{ pt: 1 }}>
                  Aperçu
                </Typography>
                <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5 }}>
                  {previewChips.map((label) => (
                    <Chip key={label} label={label} size="small" />
                  ))}
                </Box>
                {preview.byTemplate.length > 0 && (
                  <Box
                    sx={{
                      maxHeight: 200,
                      overflowY: "auto",
                      border: "1px solid",
                      borderColor: "divider",
                      borderRadius: 1,
                      py: 0.5,
                    }}
                  >
                    {preview.byTemplate.map((row) => (
                      <Stack
                        key={row.id}
                        direction="row"
                        spacing={1}
                        alignItems="center"
                        sx={{ px: 1, py: 0.25 }}
                      >
                        <Typography
                          variant="body2"
                          noWrap
                          sx={{ flex: 1, minWidth: 0 }}
                        >
                          {row.label}
                        </Typography>
                        {row.isNew && (
                          <Chip
                            size="small"
                            variant="outlined"
                            label="nouveau"
                          />
                        )}
                        <Typography variant="caption" color="text.secondary">
                          {row.count}
                        </Typography>
                      </Stack>
                    ))}
                  </Box>
                )}
                {preview.dropped > 0 && (
                  <Alert severity="warning">
                    {plural(
                      preview.dropped,
                      "annotation écartée",
                      "annotations écartées"
                    )}{" "}
                    (hors du cadre du fond).
                  </Alert>
                )}
                {preview.warnings.map((message) => (
                  <Alert key={message} severity="warning">
                    {message}
                  </Alert>
                ))}
                {preview.note && (
                  <Alert severity="info">Note de l’IA : {preview.note}</Alert>
                )}
                {preview.newPlanBaseMaps.length > 0 && (
                  <Typography variant="caption" color="text.secondary">
                    Fonds de plan créés à partir des sources :{" "}
                    {preview.newPlanBaseMaps.join(", ")}. Leur échelle et leur
                    position viennent du repère des fichiers.
                  </Typography>
                )}
                {preview.newListings.length > 0 && (
                  <Typography variant="caption" color="text.secondary">
                    Listes créées dans le scope courant :{" "}
                    {preview.newListings.join(", ")}.
                  </Typography>
                )}
                {preview.hasLegacy && (
                  <Typography variant="caption" color="text.secondary">
                    Les annotations seront créées dans «{" "}
                    {listing?.name ?? "la liste courante"} », sur le fond
                    affiché. Les modèles déjà présents dans le projet sont
                    réutilisés, les autres créés.
                  </Typography>
                )}
              </>
            )}
            {busy && (
              <Stack direction="row" spacing={1} alignItems="center">
                <CircularProgress size={14} />
                <Typography variant="caption" color="text.secondary">
                  Création en cours…
                </Typography>
              </Stack>
            )}
            {lastResult && (
              <Alert
                severity="success"
                action={
                  <Button
                    color="inherit"
                    size="small"
                    onClick={undo}
                    disabled={busy}
                  >
                    Annuler
                  </Button>
                }
              >
                {created} créés.{baseMapsSummary}
                {extendedSummary}
                {lastResult.note ? ` Note de l’IA : ${lastResult.note}` : ""}
              </Alert>
            )}
            {(lastResult?.errors ?? []).map((message) => (
              <Alert key={message} severity="warning">
                {message}
              </Alert>
            ))}
            {dropWarning && <Alert severity="warning">{dropWarning}</Alert>}
          </>
        )}
      </Stack>
      {compact ? (
        <Box
          sx={{
            p: 1.5,
            display: "flex",
            justifyContent: "flex-end",
            borderTop: "1px solid",
            borderColor: "divider",
          }}
        >
          {createButton}
        </Box>
      ) : (
        <ActionsPromptIaSteps
          activeStep={step}
          onBack={() => setStep(step - 1)}
          onNext={() => setStep(step + 1)}
          nextDisabled={step === 0 && !canDownload}
          backDisabled={busy}
          steps={steps}
          sx={{
            p: 1.5,
            borderTop: "1px solid",
            borderColor: "divider",
          }}
          finalAction={createButton}
        />
      )}
      <DialogSelectPdfResource
        open={openResources}
        onClose={() => setOpenResources(false)}
        onSelect={handleSelectResource}
        filter={isAttachableResource}
        title="Choisir une ressource"
        emptyLabel="Aucune ressource à joindre dans le projet."
      />
    </Box>
  );
}

PromptIaFlow.propTypes = {
  listingId: PropTypes.string,
  initialDescription: PropTypes.string,
  onClose: PropTypes.func,
  closeLabel: PropTypes.string,
  hideHeader: PropTypes.bool,
  templatesOnly: PropTypes.bool,
  compact: PropTypes.bool,
  onCreated: PropTypes.func,
  sx: PropTypes.object,
};
