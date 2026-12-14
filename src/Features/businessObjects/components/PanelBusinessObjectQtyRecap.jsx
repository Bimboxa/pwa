import { useMemo } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useLiveQuery } from "dexie-react-hooks";

import { clearSelection } from "Features/selection/selectionSlice";

import { Box, Chip, IconButton, Typography } from "@mui/material";
import { ArrowBack as Back } from "@mui/icons-material";

import db from "App/db/db";

import useAnnotationsV2 from "Features/annotations/hooks/useAnnotationsV2";
import useAnnotationTemplates from "Features/annotations/hooks/useAnnotationTemplates";
import useAnnotationSpriteImage from "Features/annotations/hooks/useAnnotationSpriteImage";
import usePaintedPartsQties from "Features/meshPaint/hooks/usePaintedPartsQties";
import useRelsBusinessObjectAnnotation from "../hooks/useRelsBusinessObjectAnnotation";
import useBusinessObjectTypeOfListing from "../hooks/useBusinessObjectTypeOfListing";

import AnnotationTemplateIcon from "Features/annotations/components/AnnotationTemplateIcon";
import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";

import getItemsByKey from "Features/misc/utils/getItemsByKey";
import formatBusinessObjectNumber from "../utils/formatBusinessObjectNumber";
import getBusinessObjectQtiesByTemplate from "../utils/getBusinessObjectQtiesByTemplate";
import { getTemplateRowCountLabel } from "../utils/businessObjectTemplatePaintedParts";
import getBusinessObjectQtyGap from "../utils/getBusinessObjectQtyGap";
import getBusinessObjectQtyValue from "../utils/getBusinessObjectQtyValue";
import { getBusinessObjectUnitLabel } from "../utils/getBusinessObjectQtyLabel";
import getHoursRatioUnit from "../utils/getHoursRatioUnit";
import {
  getDefaultQtyFormula,
  parseQtyFormula,
  sumAnnotationFormulaVariables,
} from "../utils/qtyFormula";
import resolveBusinessObjectAnnotationLinks from "../utils/resolveBusinessObjectAnnotationLinks";
import selectSelectedBusinessObjectId from "../utils/selectSelectedBusinessObjectId";

const CHIP_SX = {
  height: 18,
  fontSize: "0.65rem",
  "& .MuiChip-label": { px: 0.75 },
};

// Variables of a quantity formula (utils/qtyFormula): label + unit of their
// total over the annotations of a template. H (height of each annotation)
// has no meaningful total: explained, not summed.
const VARIABLE_INFO = {
  S: { label: "surface", unit: "m²" },
  S_VPP: { label: "surface vide pour plein", unit: "m²" },
  L: { label: "longueur", unit: "ml" },
  U: { label: "unité", unit: "u" },
  C: { label: "longueur de calepinage", unit: "ml" },
  H: { label: "hauteur de chaque annotation (m)" },
};

// Read-only quantity recap of the business object selected in the Viewer
// module (a row of the popper's "Quantités" side): the quantity summary
// (computed from the linked annotations, reference quantity and gap when the
// object has one) then one card per annotation template feeding the object —
// link kind, annotations count, resulting quantity and above all the
// FORMULA applied to each annotation of the template (custom, or the default
// one deduced from the object's unit), with the meaning and the total of
// each variable it uses. Nothing is editable here: formulas and links are
// edited from the Quantités module (PanelBusinessObjectProperties).
export default function PanelBusinessObjectQtyRecap() {
  const dispatch = useDispatch();

  // strings

  const backS = "Retour";
  const titleS = "Récap des quantités";
  const computedS = "Quantité calculée";
  const refS = "Quantité de référence";
  const gapS = "Écart";
  const templatesS = "Gabarits liés";
  const emptyS = "Aucune annotation liée";
  const noTemplateS = "Sans gabarit";
  const formulaS = "Formule";
  const defaultS = "par défaut";
  const constantS = "Quantité saisie pour le gabarit";
  const byAnnotationS = "Lien par annotation";
  const byTemplateS = "Lien par gabarit";

  // data — selected object + its listing type

  const businessObjectId = useSelector(selectSelectedBusinessObjectId);
  const businessObjectsUpdatedAt = useSelector(
    (s) => s.businessObjects.businessObjectsUpdatedAt
  );

  const businessObject = useLiveQuery(async () => {
    if (!businessObjectId) return null;
    const o = await db.businessObjects.get(businessObjectId);
    return o && !o.deletedAt ? o : null;
  }, [businessObjectId, businessObjectsUpdatedAt]);

  const listing = useLiveQuery(
    () =>
      businessObject?.listingId
        ? db.listings.get(businessObject.listingId)
        : null,
    [businessObject?.listingId]
  );
  const type = useBusinessObjectTypeOfListing(listing);

  // data — linked annotations

  const { value: rels } = useRelsBusinessObjectAnnotation({ businessObjectId });

  const annotations = useAnnotationsV2({
    caller: "PanelBusinessObjectQtyRecap",
    withQties: true,
    ignoreSolo: true,
    keepHiddenTemplates: true,
    filterBySelectedScope: true,
  });

  const annotationTemplates = useAnnotationTemplates();
  const spriteImage = useAnnotationSpriteImage();
  // parts painted with the templates linked as a whole (same scope)
  const { parts: paintedParts } = usePaintedPartsQties({
    keepHiddenTemplates: true,
    filterBySelectedScope: true,
    annotationTemplates,
  });

  const annotationTemplateById = useMemo(
    () => getItemsByKey(annotationTemplates ?? [], "id"),
    [annotationTemplates]
  );

  // helpers — unit the quantity is read in (the ratio unit for a task)

  const unit = type.features?.hoursBudget
    ? getHoursRatioUnit(businessObject)
    : businessObject?.unit;
  const unitLabel = getBusinessObjectUnitLabel(unit);
  const defaultFormula = getDefaultQtyFormula(unit);
  const format = (value, valueUnit = unitLabel) =>
    `${formatBusinessObjectNumber(value, 1)} ${valueUnit}`;

  // helpers — one row per template, like the "Quantités" tab

  const rows = useMemo(() => {
    if (!businessObject) return [];
    const { rowsByObjectId } = resolveBusinessObjectAnnotationLinks({
      rels,
      annotations,
      businessObjects: [businessObject],
    });
    const linkedRows = rowsByObjectId[businessObject.id] ?? [];
    const relAnnotationIds = new Set(
      linkedRows.filter(({ rel }) => rel).map(({ annotation }) => annotation.id)
    );
    return getBusinessObjectQtiesByTemplate(
      linkedRows.map(({ annotation }) => annotation),
      businessObject,
      { relAnnotationIds, paintedParts }
    ).filter(
      (row) =>
        row.annotations.length > 0 ||
        Boolean(annotationTemplateById[row.annotationTemplateId])
    );
  }, [rels, annotations, businessObject, annotationTemplateById, paintedParts]);

  // helpers — summary

  const total = useMemo(() => {
    if (rows.length === 0) return null;
    return rows.reduce((sum, row) => {
      const value = getBusinessObjectQtyValue(unit, row.qties);
      return value == null ? sum : (sum ?? 0) + value;
    }, null);
  }, [rows, unit]);

  const refQty = businessObject?.refQty;
  const gap = getBusinessObjectQtyGap(total, refQty);

  const summary = [
    { label: computedS, value: total == null ? "-" : format(total) },
  ];
  if (Number.isFinite(refQty)) {
    summary.push({ label: refS, value: format(refQty) });
    if (gap) {
      const sign = gap.delta > 0 ? "+" : "";
      const ratioS = Number.isFinite(gap.ratio)
        ? ` (${sign}${formatBusinessObjectNumber(
            Math.sign(gap.delta) * gap.ratio * 100,
            1
          )} %)`
        : "";
      summary.push({
        label: gapS,
        value: `${sign}${format(gap.delta)}${ratioS}`,
        isGap: true,
        isOver: gap.isOver,
      });
    }
  }

  // helpers — formula of a row: text, default or custom, variables + totals

  function getRowFormula(row) {
    const text = row.formula ?? defaultFormula;
    if (!text) return null;
    const parsed = parseQtyFormula(text);
    const totals = sumAnnotationFormulaVariables(
      [...row.annotations, ...row.paintedAnnotations],
      parsed.variables
    );
    return {
      text,
      isDefault: !row.formula,
      isConstant: Boolean(parsed.isConstant),
      variables: (parsed.variables ?? []).map((name) => ({
        name,
        ...VARIABLE_INFO[name],
        total: totals[name],
      })),
    };
  }

  // handlers

  function handleBack() {
    dispatch(clearSelection());
  }

  // render

  if (!businessObject) return null;

  const headerLabel = [businessObject.code, businessObject.label]
    .filter(Boolean)
    .join(" · ");

  return (
    <Box sx={{ display: "flex", flexDirection: "column", minHeight: 0 }}>
      {/* header */}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          p: 1,
          pl: 0.5,
          borderBottom: "1px solid",
          borderColor: "divider",
        }}
      >
        <IconButton onClick={handleBack} title={backS}>
          <Back />
        </IconButton>
        <Box sx={{ flexGrow: 1, minWidth: 0 }}>
          <Typography variant="caption" color="text.secondary" noWrap>
            {[titleS, listing?.name].filter(Boolean).join(" · ")}
          </Typography>
          <Typography variant="body2" sx={{ fontWeight: "bold" }} noWrap>
            {headerLabel}
          </Typography>
        </Box>
      </Box>

      <Box
        sx={{
          p: 1.5,
          display: "flex",
          flexDirection: "column",
          gap: 1.5,
          overflowY: "auto",
          minHeight: 0,
        }}
      >
        {/* summary */}
        <WhiteSectionGeneric>
          {summary.map(({ label, value, isGap, isOver }) => (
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
              <Typography
                variant="body2"
                color="inherit"
                sx={{ fontWeight: isGap ? 400 : 600, whiteSpace: "nowrap" }}
              >
                {value}
              </Typography>
            </Box>
          ))}
        </WhiteSectionGeneric>

        {/* one card per template */}
        <Typography variant="body2" sx={{ fontWeight: 600, mt: 0.5 }}>
          {templatesS}
        </Typography>
        {rows.length === 0 && (
          <Typography variant="body2" color="text.secondary">
            {emptyS}
          </Typography>
        )}
        {rows.map((row) => {
          const template = annotationTemplateById[row.annotationTemplateId];
          const formula = getRowFormula(row);
          const value = getBusinessObjectQtyValue(unit, row.qties);
          const hasRelLinks = (row.relLinkedCount ?? 0) > 0;
          const countS = getTemplateRowCountLabel(row);
          return (
            <WhiteSectionGeneric key={row.annotationTemplateId ?? "none"}>
              {/* template + quantity */}
              <Box sx={{ display: "flex", alignItems: "center" }}>
                <Box sx={{ mr: 1, display: "flex", alignItems: "center" }}>
                  <AnnotationTemplateIcon
                    template={template}
                    size={20}
                    spriteImage={spriteImage}
                  />
                </Box>
                <Typography
                  variant="body2"
                  noWrap
                  sx={{ flex: 1, minWidth: 0, fontWeight: "bold" }}
                >
                  {template?.label ?? noTemplateS}
                </Typography>
                <Typography
                  variant="body2"
                  sx={{ ml: 1, fontWeight: 600, whiteSpace: "nowrap" }}
                >
                  {value == null ? "-" : format(value)}
                </Typography>
              </Box>

              {/* link kinds + annotations count */}
              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: 0.5,
                  mt: 0.5,
                  flexWrap: "wrap",
                }}
              >
                {hasRelLinks && (
                  <Chip
                    size="small"
                    variant="outlined"
                    label={byAnnotationS}
                    sx={CHIP_SX}
                  />
                )}
                {row.isLinkedByTemplate && (
                  <Chip
                    size="small"
                    variant="outlined"
                    color="primary"
                    label={byTemplateS}
                    sx={CHIP_SX}
                  />
                )}
                <Typography variant="caption" color="text.secondary">
                  {countS}
                </Typography>
              </Box>

              {/* formula */}
              {formula && (
                <Box
                  sx={{
                    mt: 1,
                    p: 1,
                    borderRadius: 1,
                    bgcolor: "background.default",
                  }}
                >
                  <Box sx={{ display: "flex", alignItems: "baseline", gap: 1 }}>
                    <Typography variant="caption" color="text.secondary">
                      {formulaS}
                    </Typography>
                    <Typography
                      variant="body2"
                      sx={{
                        flex: 1,
                        minWidth: 0,
                        fontFamily: "monospace",
                        fontWeight: 600,
                        wordBreak: "break-word",
                      }}
                    >
                      {formula.text}
                    </Typography>
                    {formula.isDefault && (
                      <Typography variant="caption" color="text.secondary">
                        {defaultS}
                      </Typography>
                    )}
                  </Box>
                  {formula.isConstant && (
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      sx={{ display: "block", mt: 0.25 }}
                    >
                      {constantS}
                    </Typography>
                  )}
                  {formula.variables.map(({ name, label, unit: u, total }) => (
                    <Box
                      key={name}
                      sx={{
                        display: "flex",
                        alignItems: "baseline",
                        gap: 0.75,
                        mt: 0.5,
                      }}
                    >
                      <Typography
                        variant="caption"
                        sx={{ fontFamily: "monospace", fontWeight: 600 }}
                      >
                        {name}
                      </Typography>
                      <Typography
                        variant="caption"
                        color="text.secondary"
                        sx={{ flex: 1, minWidth: 0 }}
                      >
                        {label}
                      </Typography>
                      {u && (
                        <Typography
                          variant="caption"
                          sx={{ whiteSpace: "nowrap" }}
                        >
                          {format(total, u)}
                        </Typography>
                      )}
                    </Box>
                  ))}
                </Box>
              )}
            </WhiteSectionGeneric>
          );
        })}
      </Box>
    </Box>
  );
}
