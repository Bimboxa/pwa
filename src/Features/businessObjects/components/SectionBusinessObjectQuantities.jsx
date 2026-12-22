import { useEffect, useMemo, useState } from "react";
import { useDispatch } from "react-redux";

import {
  setLinkingBusinessObjectId,
  triggerRelsBusinessObjectAnnotationUpdate,
} from "../businessObjectsSlice";
import { setToaster } from "Features/layout/layoutSlice";

import { Box, InputBase, Switch, Typography } from "@mui/material";

import db from "App/db/db";

import useUpdateBusinessObject from "../hooks/useUpdateBusinessObject";
import useLinkAnnotationsToBusinessObject from "../hooks/useLinkAnnotationsToBusinessObject";
import useLinkTemplatesToBusinessObject from "../hooks/useLinkTemplatesToBusinessObject";
import useBusinessObjectPartLinks from "../hooks/useBusinessObjectPartLinks";
import usePaintedPartsQties from "Features/meshPaint/hooks/usePaintedPartsQties";
import useAnnotationGroups from "Features/annotationGroups/hooks/useAnnotationGroups";

import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";
import CardBusinessObjectTemplateQty from "./CardBusinessObjectTemplateQty";
import DialogLinkBusinessObjectAnnotations from "./DialogLinkBusinessObjectAnnotations";
import MenuBusinessObjectLinkTools from "./MenuBusinessObjectLinkTools";
import SectionBusinessObjectPartLinks from "./SectionBusinessObjectPartLinks";

import computeBusinessObjectQties from "../utils/computeBusinessObjectQties";
import getBusinessObjectQtiesByTemplate from "../utils/getBusinessObjectQtiesByTemplate";
import getBusinessObjectQtyValue from "../utils/getBusinessObjectQtyValue";
import getBusinessObjectGroupQtyRows from "../utils/getBusinessObjectGroupQtyRows";
import getBusinessObjectQtyGap from "../utils/getBusinessObjectQtyGap";
import { getBusinessObjectUnitLabel } from "../utils/getBusinessObjectQtyLabel";
import formatBusinessObjectNumber from "../utils/formatBusinessObjectNumber";
import setQtyFormulaForTemplate from "../utils/setQtyFormulaForTemplate";
import {
  getTemplateViews3dByTemplateId,
  setTemplateView3dForTemplate,
} from "../utils/templateView3d";
import { getDefaultQtyFormula, getQtyFormulaKey } from "../utils/qtyFormula";
import { parseHoursRatioInput } from "../utils/hoursRatioConversions";
import { isTemplateLinked } from "../utils/linkedTemplateIds";
import { getExcludedAnnotationIds } from "../utils/excludedAnnotationIds";

function getRefQtyText(refQty) {
  return Number.isFinite(refQty) ? formatBusinessObjectNumber(refQty, 3) : "";
}

// Content of the "Quantités" tab of the business object properties: the
// quantity summary (computed quantity — the SAME rollup as the objects tree,
// computeBusinessObjectQties: the annotations feeding the object plus its
// part links —, reference quantity — editable, saved on blur — and gap —
// absolute + percentage), the "Relier" tools button
// (MenuBusinessObjectLinkTools: by template, by annotation, by face / edge,
// each in inclusion / exclusion — "par gabarit":
// DialogLinkBusinessObjectAnnotations, whole-template link,
// businessObject.linkedTemplateIds; "par annotation": picking mode, rels —
// the "Sélection" tool is on the object's row only: this panel shows while
// the object is the selection), then what is linked,
// from the widest link to the most precise, one heading each:
// - "Gabarits liés": one card per template linked by template;
// - "Annotations liées": one card per template of the annotations linked one
//   by one (CardBusinessObjectTemplateQty);
// - "Faces liées" / "Arêtes liées": the part links
//   (SectionBusinessObjectPartLinks).
// A template linked as a whole also brings the faces / edges painted with it
// (usePaintedPartsQties, businessObjectTemplatePaintedParts): counted in its
// card and in the computed quantity.
// "Décomposer par groupe" (switch under the summary,
// businessObject.splitByGroup): the computed quantity is broken down per
// annotation group (Features/annotationGroups) — rows listed under the
// switch, and under the object's row in the tree.
// The cards cover every annotation feeding the object, the MAIN ones
// ("Localisation") included — the rollup counts both. The "Configuration par
// tag" card lives in the "Infos" tab.
// linkedRows: [{annotation, rel | null, byAnnotation, byTemplate}]
// (resolveBusinessObjectAnnotationLinks); annotations: every annotation in
// scope (for the "link all" action and the template picker); unit: the unit
// the quantity is read in (the ratio unit for a task); showRefQty: false for
// the types without reference quantity (tasks).
export default function SectionBusinessObjectQuantities({
  businessObject,
  unit,
  showRefQty,
  linkedRows,
  annotations,
  annotationTemplateById,
  spriteImage,
  emptyLabel,
  onOpenTemplate,
}) {
  const dispatch = useDispatch();

  // strings

  const computedS = "Quantité calculée";
  const refS = "Quantité de référence";
  const gapS = "Écart";
  const templatesS = "Gabarits liés";
  const noTemplateS = "Aucun gabarit lié";
  const annotationsS = "Annotations liées";
  const facesS = "Faces liées";
  const noFaceS = "Aucune face liée";
  const edgesS = "Arêtes liées";
  const noEdgeS = "Aucune arête liée";
  const splitByGroupS = "Décomposer par groupe";
  const noGroupRowS = "Aucune annotation liée à répartir";

  // data

  const updateBusinessObject = useUpdateBusinessObject();
  const linkAnnotations = useLinkAnnotationsToBusinessObject();
  const { linkTemplates, unlinkTemplate } = useLinkTemplatesToBusinessObject();
  // "Lien par partie": measured faces / edges linked to the object
  const partLinks = useBusinessObjectPartLinks({
    businessObjectId: businessObject?.id,
    enabled: Boolean(businessObject?.id),
  });

  // parts painted with the templates linked as a whole ("Pinceau"), same
  // scope as `annotations`
  const { parts: paintedParts } = usePaintedPartsQties({
    enabled: Boolean(businessObject?.id),
    keepHiddenTemplates: true,
    filterBySelectedScope: true,
  });

  // annotation groups of the scope ("Décomposer par groupe")
  const splitByGroup = Boolean(businessObject?.splitByGroup);
  const annotationGroups = useAnnotationGroups({ enabled: splitByGroup });

  // state — reference quantity text ("" = none), committed on blur

  const [refQtyText, setRefQtyText] = useState("");

  useEffect(() => {
    setRefQtyText(getRefQtyText(businessObject.refQty));
  }, [businessObject.id, businessObject.refQty]);

  // state — link dialog

  const [openLinkDialog, setOpenLinkDialog] = useState(false);

  // helpers — rels of the rows linked by annotation

  const relByAnnotationId = useMemo(() => {
    const byId = {};
    (linkedRows ?? []).forEach(({ annotation, rel }) => {
      if (rel) byId[annotation.id] = rel;
    });
    return byId;
  }, [linkedRows]);

  const relAnnotationIds = useMemo(
    () => new Set(Object.keys(relByAnnotationId)),
    [relByAnnotationId]
  );

  // every annotation feeding the object (both link kinds)
  const linkedAnnotationIdSet = useMemo(
    () => new Set((linkedRows ?? []).map(({ annotation }) => annotation.id)),
    [linkedRows]
  );

  // one row per template; the empty row seeded for a linked template whose
  // template no longer exists is hidden
  const rows = useMemo(
    () =>
      getBusinessObjectQtiesByTemplate(
        (linkedRows ?? []).map(({ annotation }) => annotation),
        businessObject,
        { relAnnotationIds, paintedParts }
      ).filter(
        (row) =>
          row.annotations.length > 0 ||
          Boolean(annotationTemplateById?.[row.annotationTemplateId])
      ),
    [
      linkedRows,
      businessObject,
      relAnnotationIds,
      annotationTemplateById,
      paintedParts,
    ]
  );

  // annotations of each linked template EXCLUDED from its expansion (the
  // resolver drops them from linkedRows; exclusions of a template not linked
  // by template are moot and ignored)
  const excludedIdsByKey = useMemo(() => {
    const excludedIds = new Set(getExcludedAnnotationIds(businessObject));
    const byKey = {};
    if (excludedIds.size === 0) return byKey;
    (annotations ?? []).forEach((annotation) => {
      if (annotation.isMeshCell || !excludedIds.has(annotation.id)) return;
      if (!isTemplateLinked(businessObject, annotation.annotationTemplateId))
        return;
      const key = getQtyFormulaKey(annotation.annotationTemplateId);
      if (!byKey[key]) byKey[key] = [];
      byKey[key].push(annotation.id);
    });
    return byKey;
  }, [annotations, businessObject]);

  // annotations of each template not feeding the object yet (mesh cells
  // skipped: their parent is the one to link; excluded annotations of a
  // linked template are "excluded", not "unlinked")
  const unlinkedIdsByKey = useMemo(() => {
    const byKey = {};
    (annotations ?? []).forEach((annotation) => {
      if (annotation.isMeshCell || linkedAnnotationIdSet.has(annotation.id))
        return;
      const key = getQtyFormulaKey(annotation.annotationTemplateId);
      if (excludedIdsByKey[key]?.includes(annotation.id)) return;
      if (!byKey[key]) byKey[key] = [];
      byKey[key].push(annotation.id);
    });
    return byKey;
  }, [annotations, linkedAnnotationIdSet, excludedIdsByKey]);

  // helpers — summary: total = Σ of the template rows, in the object's unit

  const unitLabel = getBusinessObjectUnitLabel(unit);
  const format = (value) =>
    `${formatBusinessObjectNumber(value, 1)} ${unitLabel}`;

  // same rollup as the objects tree (useBusinessObjectQties): annotations
  // feeding the object + part links, precedence rule and formulas applied
  const { objectQties, qtiesByGroupKey } = useMemo(() => {
    const { qtiesByObjectId, qtiesByGroupKeyByObjectId } =
      computeBusinessObjectQties({
        rels: (linkedRows ?? []).map(({ rel }) => rel).filter(Boolean),
        annotations,
        businessObjects: [businessObject],
        partLinks,
        paintedParts,
        annotationGroups,
      });
    return {
      objectQties: qtiesByObjectId[businessObject.id] ?? null,
      qtiesByGroupKey: qtiesByGroupKeyByObjectId[businessObject.id] ?? null,
    };
  }, [
    linkedRows,
    annotations,
    businessObject,
    partLinks,
    paintedParts,
    annotationGroups,
  ]);
  // "Décomposer par groupe": one row per group feeding the object
  const groupRows = splitByGroup
    ? getBusinessObjectGroupQtyRows({ unit, qtiesByGroupKey, annotationGroups })
    : [];
  const total = getBusinessObjectQtyValue(unit, objectQties ?? {});

  const refQty = businessObject.refQty;
  const gap = objectQties ? getBusinessObjectQtyGap(total, refQty) : null;

  // cards: templates linked as a whole, then annotations linked one by one
  const templateRows = rows.filter((row) => row.isLinkedByTemplate);
  const annotationRows = rows.filter((row) => !row.isLinkedByTemplate);

  let gapValueS = "-";
  if (gap) {
    const sign = gap.delta > 0 ? "+" : "";
    const ratioS = Number.isFinite(gap.ratio)
      ? ` (${sign}${formatBusinessObjectNumber(
          Math.sign(gap.delta) * gap.ratio * 100,
          1
        )} %)`
      : "";
    gapValueS = `${sign}${format(gap.delta)}${ratioS}`;
  }

  const summary = [
    { label: computedS, value: total == null ? "-" : format(total) },
    ...(showRefQty
      ? [
          { label: refS, isRef: true },
          { label: gapS, value: gapValueS, isGap: true, isOver: gap?.isOver },
        ]
      : []),
  ];

  // handlers

  function handleRefQtyBlur() {
    // untouched text: the stored value (maybe more precise) is kept
    if (refQtyText === getRefQtyText(refQty)) return;
    const next = parseHoursRatioInput(refQtyText.replace(/\s/g, ""));
    if (next !== (refQty ?? null))
      updateBusinessObject(businessObject.id, { refQty: next });
    else setRefQtyText(getRefQtyText(next));
  }

  function handleRefQtyKeyDown(e) {
    if (e.key === "Enter") e.target.blur();
    if (e.key === "Escape") setRefQtyText(getRefQtyText(refQty));
  }

  function handleFormulaChange(annotationTemplateId, formula) {
    updateBusinessObject(businessObject.id, {
      qtyFormulas: setQtyFormulaForTemplate(
        businessObject.qtyFormulas,
        annotationTemplateId,
        formula,
        getDefaultQtyFormula(unit)
      ),
    });
  }

  function handleView3dChange(annotationTemplateId, view, defaultView) {
    updateBusinessObject(businessObject.id, {
      templateViews3d: setTemplateView3dForTemplate(
        businessObject.templateViews3d,
        annotationTemplateId,
        view,
        defaultView
      ),
    });
  }

  function handleLinkAll(row) {
    const annotationIds =
      unlinkedIdsByKey[getQtyFormulaKey(row.annotationTemplateId)];
    if (!annotationIds?.length) return;
    linkAnnotations({ businessObject, annotationIds });
  }

  // linked by template: the template link goes first (a second click on a
  // row still linked by annotation then deletes the rels); the exclusions of
  // the template's annotations go with it
  async function handleUnlinkAll(row) {
    if (row.isLinkedByTemplate) {
      await unlinkTemplate({
        businessObject,
        annotationTemplateId: row.annotationTemplateId,
        annotationIdsToForget:
          excludedIdsByKey[getQtyFormulaKey(row.annotationTemplateId)],
      });
      return;
    }
    const relIds = row.annotations
      .map((annotation) => relByAnnotationId[annotation.id]?.id)
      .filter(Boolean);
    if (relIds.length === 0) return;
    try {
      await db.relsBusinessObjectAnnotation.bulkDelete(relIds);
      dispatch(triggerRelsBusinessObjectAnnotationUpdate());
      dispatch(
        setToaster({
          message: `${relIds.length} annotation${
            relIds.length > 1 ? "s" : ""
          } déliée${relIds.length > 1 ? "s" : ""} de "${businessObject.label}"`,
        })
      );
    } catch (error) {
      console.error("[SectionBusinessObjectQuantities] unlink all", error);
      dispatch(
        setToaster({ message: error?.message ?? `${error}`, isError: true })
      );
    }
  }

  // Link tools: the template picker for "par gabarit" in inclusion, the
  // picking mode on the plan (armed with the tool and its flavour) otherwise.
  function handleRunLinkTool(tool, mode) {
    if (tool === "TEMPLATE" && mode !== "EXCLUDE") {
      setOpenLinkDialog(true);
      return;
    }
    dispatch(setLinkingBusinessObjectId({ id: businessObject.id, mode, tool }));
  }

  async function handleLinkByTemplate(annotationTemplateIds) {
    setOpenLinkDialog(false);
    const labelById = {};
    annotationTemplateIds.forEach((id) => {
      labelById[id] = annotationTemplateById?.[id]?.label;
    });
    await linkTemplates({ businessObject, annotationTemplateIds, labelById });
  }

  // render

  return (
    <Box sx={{ p: 1.5, display: "flex", flexDirection: "column", gap: 1.5 }}>
      <WhiteSectionGeneric>
        {summary.map(({ label, value, isGap, isOver, isRef }) => (
          <Box
            key={label}
            sx={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 1,
              py: 0.25,
              color: isOver ? "warning.main" : "text.primary",
            }}
          >
            <Typography
              variant="body2"
              color={isOver ? "inherit" : "text.secondary"}
            >
              {label}
            </Typography>
            {isRef ? (
              <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                <InputBase
                  value={refQtyText}
                  placeholder="-"
                  onChange={(e) => setRefQtyText(e.target.value)}
                  onBlur={handleRefQtyBlur}
                  onKeyDown={handleRefQtyKeyDown}
                  inputProps={{ "aria-label": label }}
                  sx={{
                    width: 90,
                    px: 0.5,
                    borderRadius: 1,
                    border: "1px solid",
                    borderColor: "divider",
                    typography: "body2",
                    fontWeight: 600,
                    "&.Mui-focused": { borderColor: "primary.main" },
                    "& input": { p: 0.25, textAlign: "right" },
                  }}
                />
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  {unitLabel}
                </Typography>
              </Box>
            ) : (
              <Typography
                variant="body2"
                color="inherit"
                sx={{ fontWeight: isGap ? 400 : 600, whiteSpace: "nowrap" }}
              >
                {value}
              </Typography>
            )}
          </Box>
        ))}
        {/* "Décomposer par groupe": switch + the quantity of each group */}
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 1,
            py: 0.25,
          }}
        >
          <Typography variant="body2" color="text.secondary">
            {splitByGroupS}
          </Typography>
          <Switch
            size="small"
            checked={splitByGroup}
            onChange={(e) =>
              updateBusinessObject(businessObject.id, {
                splitByGroup: e.target.checked,
              })
            }
            inputProps={{ "aria-label": splitByGroupS }}
          />
        </Box>
        {splitByGroup && groupRows.length === 0 && (
          <Typography
            variant="caption"
            sx={{
              display: "block",
              fontStyle: "italic",
              color: "text.disabled",
            }}
          >
            {noGroupRowS}
          </Typography>
        )}
        {groupRows.map((row) => (
          <Box
            key={row.key || "none"}
            sx={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 1,
              pl: 1.5,
              py: 0.25,
              fontStyle: "italic",
              color: "text.disabled",
            }}
          >
            <Typography variant="body2" color="inherit" noWrap>
              {row.name}
            </Typography>
            <Typography
              variant="body2"
              color="inherit"
              sx={{ whiteSpace: "nowrap" }}
            >
              {row.label}
            </Typography>
          </Box>
        ))}
      </WhiteSectionGeneric>

      {/* link tools */}
      <MenuBusinessObjectLinkTools onRun={handleRunLinkTool} />

      {/* what is linked, from the widest link to the most precise */}
      {[
        { key: "T", title: templatesS, list: templateRows, empty: noTemplateS },
        {
          key: "A",
          title: annotationsS,
          list: annotationRows,
          empty: emptyLabel,
        },
      ].map(({ key, title, list, empty }) => [
        <Typography
          key={`${key}-title`}
          variant="body2"
          sx={{ fontWeight: 600, mt: 0.5 }}
        >
          {list.length > 0 ? `${title} (${list.length})` : title}
        </Typography>,
        list.length === 0 ? (
          <Typography
            key={`${key}-empty`}
            variant="body2"
            color="text.secondary"
          >
            {empty}
          </Typography>
        ) : (
          list.map((row) => (
            <CardBusinessObjectTemplateQty
              key={row.annotationTemplateId ?? "none"}
              row={row}
              template={annotationTemplateById[row.annotationTemplateId]}
              unit={unit}
              unlinkedCount={
                unlinkedIdsByKey[getQtyFormulaKey(row.annotationTemplateId)]
                  ?.length ?? 0
              }
              excludedCount={
                excludedIdsByKey[getQtyFormulaKey(row.annotationTemplateId)]
                  ?.length ?? 0
              }
              spriteImage={spriteImage}
              view3d={
                getTemplateViews3dByTemplateId(businessObject)?.[
                  getQtyFormulaKey(row.annotationTemplateId)
                ] ?? null
              }
              onFormulaChange={handleFormulaChange}
              onView3dChange={handleView3dChange}
              onLinkAll={handleLinkAll}
              onUnlinkAll={handleUnlinkAll}
              onOpen={(r) =>
                onOpenTemplate(getQtyFormulaKey(r.annotationTemplateId))
              }
            />
          ))
        ),
      ])}

      <Typography variant="body2" sx={{ fontWeight: 600, mt: 0.5 }}>
        {facesS}
      </Typography>
      <SectionBusinessObjectPartLinks
        businessObject={businessObject}
        partType="FACE"
        emptyLabel={noFaceS}
      />
      <Typography variant="body2" sx={{ fontWeight: 600, mt: 0.5 }}>
        {edgesS}
      </Typography>
      <SectionBusinessObjectPartLinks
        businessObject={businessObject}
        partType="EDGE"
        emptyLabel={noEdgeS}
      />

      {openLinkDialog && (
        <DialogLinkBusinessObjectAnnotations
          open={openLinkDialog}
          businessObject={businessObject}
          annotations={annotations}
          annotationTemplateById={annotationTemplateById}
          spriteImage={spriteImage}
          onClose={() => setOpenLinkDialog(false)}
          onLinkByTemplate={handleLinkByTemplate}
        />
      )}
    </Box>
  );
}
