import { useMemo } from "react";

import { useDispatch, useSelector } from "react-redux";

import { setImageModeLegendOverlay } from "../mapEditorSlice";

import { Box, IconButton, Typography } from "@mui/material";
import {
  Numbers,
  PlaylistAddCheck,
  PlaylistRemove,
  Visibility,
  VisibilityOff,
} from "@mui/icons-material";

import DialogGeneric from "Features/layout/components/DialogGeneric";
import FieldTextV2 from "Features/form/components/FieldTextV2";
import AnnotationTemplateIcon from "Features/annotations/components/AnnotationTemplateIcon";
import LegendFillSwatch from "Features/legend/components/LegendFillSwatch";
import { InputManualQty } from "Features/legend/components/SectionLegendManualQties";

import useAnnotationTemplates from "Features/annotations/hooks/useAnnotationTemplates";
import useAnnotationSpriteImage from "Features/annotations/hooks/useAnnotationSpriteImage";
import useUpdateAnnotationTemplate from "Features/annotations/hooks/useUpdateAnnotationTemplate";
import useUpdateAnnotationTemplates from "Features/annotations/hooks/useUpdateAnnotationTemplates";
import useUpdateBusinessObject from "Features/businessObjects/hooks/useUpdateBusinessObject";
import useSetBusinessObjectsHiddenInLegend from "Features/businessObjects/hooks/useSetBusinessObjectsHiddenInLegend";

import getItemsByKey from "Features/misc/utils/getItemsByKey";
import getManualQtyDeviationLabel from "Features/legend/utils/getManualQtyDeviationLabel";
import { normalizeLegendGroupLabel } from "Features/legend/utils/getLegendGroupHeaders";

// Height of the small TextField: the other cells of a row center on it so the
// deviation label can grow under the qty without shifting them.
const FIELD_HEIGHT = 40;

// Width of a small IconButton (16px icon + 5px padding each side): the
// spacer of the header line that keeps the legend-wide qty button in the
// column of the rows' qty buttons.
const ICON_BUTTON_WIDTH = 26;

// Legend editor of the capture tool, opened by the Edit button drawn on the
// legend (ImageModeOverlay). One row per template having an annotation on the
// displayed base map(s) — the templates hidden in the legend included, greyed
// — grouped by listing in the legend order:
//   icon | legend label (template.labelLegend, committed on blur)
//        | legend button (imageModeLegendOverlay.rowHiddenById)
//        | manual qty (imageModeLegendOverlay.hardCodedQtiesById) | unit
//        | qty button (imageModeLegendOverlay.qtyHiddenById)
//        | eye (template.hiddenInLegend)
// Each listing title carries its own eye: it flags / unflags every template
// of the listing at once (one batched write). A listing whose templates are
// all hidden is drawn collapsed — greyed title, no template rows.
// Inside a listing, the rows of a template group (`groupLabel`) come under a
// group line: legend name of the group (groupLabelLegend, committed on blur,
// the group label as placeholder) | eye (groupLabelHiddenInLegend — hides the
// group TITLE of the legend, its rows stay). Both are written on every
// template of the group in the listing (one batched write).
// A qty button above the rows, in the column of the rows' qty buttons,
// toggles the quantities column of the legend (imageModeLegendOverlay.showQty,
// shared with the condensed toolbar and the "Export rapide" panel). The qty
// button of a row hides the quantity of that row only (its cell is drawn
// empty in the legend). The legend button of a row removes the row from the
// legend of the capture only (the annotations stay drawn, the template is
// not written — unlike the eye). The manual qty cells are blanked — kept in the
// layout, so the columns stay aligned — while their quantity is hidden.
// While a business objects listing is the legend of the editors (rows
// flagged `isBusinessObject`), the section lists its OBJECTS instead:
//   swatch (colour + texture) | name of the object (read only) | legend button
//        | manual qty | unit | qty button | eye (businessObject.hiddenInLegend)
// under the titles of their parents (row.groupName); the listing eye flags
// every listed object at once.
// Rows come from the Redux mirror written by ImageModeOverlay
// (imageModeLegendQtyRows), templates from the live query: the legend under
// the dialog follows every commit.
export default function DialogEditCaptureLegend({ open, onClose }) {
  const dispatch = useDispatch();

  // strings

  const titleS = "Légende";
  const emptyS = "Aucun élément de légende.";
  const showListingS = "Afficher la liste dans la légende";
  const hideListingS = "Masquer la liste de la légende";
  const labelPlaceholderS = "Libellé légende";
  const showGroupS = "Afficher le titre du groupe dans la légende";
  const hideGroupS = "Masquer le titre du groupe de la légende";
  const qtiesS = "Quantités";
  const showQtyS = "Afficher les quantités";
  const hideQtyS = "Masquer les quantités";

  // data

  const rows = useSelector((s) => s.mapEditor.imageModeLegendQtyRows);
  const overlay = useSelector((s) => s.mapEditor.imageModeLegendOverlay);
  const annotationTemplates = useAnnotationTemplates({ skip: !open });
  const spriteImage = useAnnotationSpriteImage();

  const updateAnnotationTemplate = useUpdateAnnotationTemplate();
  const updateAnnotationTemplates = useUpdateAnnotationTemplates();
  const updateBusinessObject = useUpdateBusinessObject();
  const setBusinessObjectsHiddenInLegend =
    useSetBusinessObjectsHiddenInLegend();

  // helpers

  const templateById = useMemo(
    () => getItemsByKey(annotationTemplates, "id"),
    [annotationTemplates]
  );

  const hardCodedQtiesById = overlay?.hardCodedQtiesById ?? {};
  const qtyHiddenById = overlay?.qtyHiddenById ?? {};
  const rowHiddenById = overlay?.rowHiddenById ?? {};
  const showQty = overlay?.showQty ?? true;

  // rows grouped by listing section (legend order)
  const groups = useMemo(() => {
    const result = [];
    let current = null;
    (rows ?? []).forEach((row) => {
      const name = row.listingName ?? "";
      if (!current || current.listingName !== name) {
        current = { listingName: name, rows: [] };
        result.push(current);
      }
      current.rows.push(row);
    });
    return result;
  }, [rows]);

  // templates of a listing section + whether they are all hidden in the legend
  function getGroupTemplates(group) {
    return group.rows.map((row) => templateById[row.id]).filter(Boolean);
  }

  // section of a business objects legend
  function getIsBusinessObjectsGroup(group) {
    return group.rows.some((row) => row.isBusinessObject);
  }

  function getGroupIsHidden(group) {
    if (getIsBusinessObjectsGroup(group))
      return group.rows.every((row) => row.hiddenInLegend);
    const templates = getGroupTemplates(group);
    return templates.length > 0 && templates.every((t) => t.hiddenInLegend);
  }

  // rows of a listing section split in runs of the same template group, in
  // the legend order: [{ key, groupLabel, templates, rows }] — key "" = rows
  // without group. `templates` = every template of the group in the listing,
  // on the plan or not.
  function getSubGroups(group) {
    const subGroups = [];
    let current = null;
    group.rows.forEach((row) => {
      const template = templateById[row.id];
      if (!template) return;
      const key = normalizeLegendGroupLabel(template.groupLabel);
      if (!current || current.key !== key) {
        current = {
          key,
          groupLabel: (template.groupLabel ?? "").trim(),
          templates: key
            ? (annotationTemplates ?? []).filter(
                (t) =>
                  t.listingId === template.listingId &&
                  normalizeLegendGroupLabel(t.groupLabel) === key
              )
            : [],
          rows: [],
        };
        subGroups.push(current);
      }
      current.rows.push({ row, template });
    });
    return subGroups;
  }

  // handlers

  // only the templates that change are written
  function handleGroupLabelLegendChange(subGroup, value) {
    const groupLabelLegend = (value ?? "").trim();
    const updates = subGroup.templates
      .filter((t) => (t.groupLabelLegend ?? "") !== groupLabelLegend)
      .map((t) => ({ id: t.id, groupLabelLegend }));
    updateAnnotationTemplates(updates);
  }

  function handleToggleGroupLabelHidden(subGroup, isHidden) {
    const groupLabelHiddenInLegend = !isHidden;
    const updates = subGroup.templates
      .filter(
        (t) => Boolean(t.groupLabelHiddenInLegend) !== groupLabelHiddenInLegend
      )
      .map((t) => ({ id: t.id, groupLabelHiddenInLegend }));
    updateAnnotationTemplates(updates);
  }

  function handleLabelLegendChange(template, labelLegend) {
    updateAnnotationTemplate({ ...template, labelLegend });
  }

  function handleToggleHiddenInLegend(template) {
    updateAnnotationTemplate({
      ...template,
      hiddenInLegend: !template.hiddenInLegend,
    });
  }

  // hide every template of the listing, or show them all back once the
  // listing is fully hidden — only the templates that change are written
  function handleToggleListingHidden(group) {
    const hiddenInLegend = !getGroupIsHidden(group);
    if (getIsBusinessObjectsGroup(group)) {
      setBusinessObjectsHiddenInLegend(
        group.rows
          .filter((row) => Boolean(row.hiddenInLegend) !== hiddenInLegend)
          .map((row) => row.id),
        hiddenInLegend
      );
      return;
    }
    const updates = getGroupTemplates(group)
      .filter((t) => Boolean(t.hiddenInLegend) !== hiddenInLegend)
      .map((t) => ({ id: t.id, hiddenInLegend }));
    updateAnnotationTemplates(updates);
  }

  // setImageModeLegendOverlay replaces the whole object: spread the current one
  function handleToggleShowQty() {
    dispatch(setImageModeLegendOverlay({ ...overlay, showQty: !showQty }));
  }

  function handleToggleQtyHidden(rowId) {
    const next = { ...qtyHiddenById };
    if (next[rowId]) delete next[rowId];
    else next[rowId] = true;
    dispatch(setImageModeLegendOverlay({ ...overlay, qtyHiddenById: next }));
  }

  function handleToggleRowHidden(rowId) {
    const next = { ...rowHiddenById };
    if (next[rowId]) delete next[rowId];
    else next[rowId] = true;
    dispatch(setImageModeLegendOverlay({ ...overlay, rowHiddenById: next }));
  }

  function handleHardCodedQtyChange(templateId, value) {
    const next = { ...hardCodedQtiesById };
    if (value == null) delete next[templateId];
    else next[templateId] = value;
    dispatch(
      setImageModeLegendOverlay({ ...overlay, hardCodedQtiesById: next })
    );
  }

  // render

  return (
    <DialogGeneric
      open={open}
      onClose={onClose}
      title={titleS}
      width={560}
      // keep the editor shortcuts (V, D, Backspace…) out of the inputs
      onKeyDown={(e) => e.stopPropagation()}
    >
      {/* legend-wide qty button, kept above the scrollable rows, in the
          column of the rows' qty buttons (the spacer stands for their eye) */}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "flex-end",
          gap: 1,
          px: 2,
          pb: 1,
        }}
      >
        <Typography variant="caption" color="text.secondary">
          {qtiesS}
        </Typography>
        <IconButton
          size="small"
          onClick={handleToggleShowQty}
          title={showQty ? hideQtyS : showQtyS}
        >
          <Numbers
            sx={{
              fontSize: 16,
              color: showQty ? "action.active" : "text.disabled",
            }}
          />
        </IconButton>
        <Box sx={{ width: ICON_BUTTON_WIDTH, flexShrink: 0 }} />
      </Box>

      <Box sx={{ flex: 1, minHeight: 0, overflowY: "auto", px: 2, pb: 2 }}>
        {groups.length === 0 && (
          <Typography variant="body2" color="text.secondary">
            {emptyS}
          </Typography>
        )}

        {groups.map((group, groupIdx) => {
          const groupIsHidden = getGroupIsHidden(group);
          return (
            <Box key={`${group.listingName}-${groupIdx}`} sx={{ mb: 1.5 }}>
              {Boolean(group.listingName) && (
                <Box
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    gap: 1,
                    mb: 0.5,
                  }}
                >
                  <Typography
                    variant="body2"
                    sx={{
                      flex: 1,
                      minWidth: 0,
                      fontWeight: "bold",
                      color: groupIsHidden ? "text.disabled" : "text.primary",
                    }}
                    noWrap
                  >
                    {group.listingName}
                  </Typography>
                  <IconButton
                    size="small"
                    onClick={() => handleToggleListingHidden(group)}
                    title={groupIsHidden ? showListingS : hideListingS}
                  >
                    {groupIsHidden ? (
                      <VisibilityOff sx={{ fontSize: 16 }} />
                    ) : (
                      <Visibility sx={{ fontSize: 16 }} />
                    )}
                  </IconButton>
                </Box>
              )}

              {(!groupIsHidden || !group.listingName) &&
                getIsBusinessObjectsGroup(group) &&
                group.rows.map((row, rowIdx) => (
                  <Box key={row.id}>
                    {Boolean(row.groupName) &&
                      row.groupName !== group.rows[rowIdx - 1]?.groupName && (
                        <Typography
                          variant="caption"
                          color="text.secondary"
                          noWrap
                          sx={{
                            display: "block",
                            pt: 1,
                            pb: 0.25,
                            textTransform: "uppercase",
                            letterSpacing: 0.5,
                          }}
                        >
                          {row.groupName}
                        </Typography>
                      )}
                    <RowLegendBusinessObject
                      row={row}
                      showQty={showQty}
                      manualQty={hardCodedQtiesById[row.id]}
                      isQtyHidden={Boolean(qtyHiddenById[row.id])}
                      onToggleQtyHidden={() => handleToggleQtyHidden(row.id)}
                      isRowHidden={Boolean(rowHiddenById[row.id])}
                      onToggleRowHidden={() => handleToggleRowHidden(row.id)}
                      onToggleHiddenInLegend={() =>
                        updateBusinessObject(row.id, {
                          hiddenInLegend: !row.hiddenInLegend,
                        })
                      }
                      onManualQtyChange={(v) =>
                        handleHardCodedQtyChange(row.id, v)
                      }
                    />
                  </Box>
                ))}

              {(!groupIsHidden || !group.listingName) &&
                !getIsBusinessObjectsGroup(group) &&
                getSubGroups(group).map((subGroup, subGroupIdx) => {
                  const groupTitleIsHidden = subGroup.templates.some(
                    (t) => t.groupLabelHiddenInLegend
                  );
                  const groupLabelLegend =
                    subGroup.templates.find((t) =>
                      (t.groupLabelLegend ?? "").trim()
                    )?.groupLabelLegend ?? "";
                  return (
                    <Box key={`${subGroup.key}-${subGroupIdx}`}>
                      {Boolean(subGroup.key) && (
                        <RowLegendGroup
                          value={groupLabelLegend}
                          placeholder={subGroup.groupLabel}
                          isHidden={groupTitleIsHidden}
                          toggleTitle={
                            groupTitleIsHidden ? showGroupS : hideGroupS
                          }
                          onChange={(v) =>
                            handleGroupLabelLegendChange(subGroup, v)
                          }
                          onToggleHidden={() =>
                            handleToggleGroupLabelHidden(
                              subGroup,
                              groupTitleIsHidden
                            )
                          }
                        />
                      )}
                      {subGroup.rows.map(({ row, template }) => (
                        <RowLegendTemplate
                          key={row.id}
                          row={row}
                          template={template}
                          spriteImage={spriteImage}
                          showQty={showQty}
                          manualQty={hardCodedQtiesById[row.id]}
                          isQtyHidden={Boolean(qtyHiddenById[row.id])}
                          onToggleQtyHidden={() =>
                            handleToggleQtyHidden(row.id)
                          }
                          isRowHidden={Boolean(rowHiddenById[row.id])}
                          onToggleRowHidden={() =>
                            handleToggleRowHidden(row.id)
                          }
                          labelPlaceholder={template.label || labelPlaceholderS}
                          onLabelLegendChange={(v) =>
                            handleLabelLegendChange(template, v)
                          }
                          onToggleHiddenInLegend={() =>
                            handleToggleHiddenInLegend(template)
                          }
                          onManualQtyChange={(v) =>
                            handleHardCodedQtyChange(row.id, v)
                          }
                        />
                      ))}
                    </Box>
                  );
                })}
            </Box>
          );
        })}
      </Box>
    </DialogGeneric>
  );
}

// Group line: legend name of the group + eye of its title.
function RowLegendGroup({
  value,
  placeholder,
  isHidden,
  toggleTitle,
  onChange,
  onToggleHidden,
}) {
  // render

  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 1,
        pt: 0.75,
        pb: 0.25,
      }}
    >
      <Box
        sx={{
          flex: 1,
          minWidth: 0,
          opacity: isHidden ? 0.5 : 1,
          "& input": {
            fontSize: (theme) => theme.typography.caption.fontSize,
            textTransform: "uppercase",
            letterSpacing: 0.5,
            color: "text.secondary",
          },
        }}
      >
        <FieldTextV2
          value={value}
          onChange={onChange}
          options={{
            fullWidth: true,
            showLabel: false,
            placeholder,
            changeOnBlur: true,
          }}
        />
      </Box>
      <IconButton size="small" onClick={onToggleHidden} title={toggleTitle}>
        {isHidden ? (
          <VisibilityOff sx={{ fontSize: 16 }} />
        ) : (
          <Visibility sx={{ fontSize: 16 }} />
        )}
      </IconButton>
    </Box>
  );
}

function RowLegendTemplate({
  row,
  template,
  spriteImage,
  showQty,
  manualQty,
  isQtyHidden,
  onToggleQtyHidden,
  isRowHidden,
  onToggleRowHidden,
  labelPlaceholder,
  onLabelLegendChange,
  onToggleHiddenInLegend,
  onManualQtyChange,
}) {
  // render

  return (
    <RowLegendItem
      row={row}
      isHidden={Boolean(template.hiddenInLegend)}
      showQty={showQty}
      manualQty={manualQty}
      isQtyHidden={isQtyHidden}
      onToggleQtyHidden={onToggleQtyHidden}
      isRowHidden={isRowHidden}
      onToggleRowHidden={onToggleRowHidden}
      onToggleHiddenInLegend={onToggleHiddenInLegend}
      onManualQtyChange={onManualQtyChange}
      icon={
        <AnnotationTemplateIcon
          template={template}
          size={18}
          spriteImage={spriteImage}
        />
      }
    >
      {/* legend label — committed on blur (or Enter), like the template form */}
      <FieldTextV2
        value={template.labelLegend ?? ""}
        onChange={onLabelLegendChange}
        options={{
          fullWidth: true,
          showLabel: false,
          placeholder: labelPlaceholder,
          changeOnBlur: true,
        }}
      />
    </RowLegendItem>
  );
}

// Row of a business object (legend of a business objects listing): its
// legend style, its name (edited in the objects' tree, not here).
function RowLegendBusinessObject({
  row,
  showQty,
  manualQty,
  isQtyHidden,
  onToggleQtyHidden,
  isRowHidden,
  onToggleRowHidden,
  onToggleHiddenInLegend,
  onManualQtyChange,
}) {
  // render

  return (
    <RowLegendItem
      row={row}
      isHidden={Boolean(row.hiddenInLegend)}
      showQty={showQty}
      manualQty={manualQty}
      isQtyHidden={isQtyHidden}
      onToggleQtyHidden={onToggleQtyHidden}
      isRowHidden={isRowHidden}
      onToggleRowHidden={onToggleRowHidden}
      onToggleHiddenInLegend={onToggleHiddenInLegend}
      onManualQtyChange={onManualQtyChange}
      icon={
        <LegendFillSwatch
          color={row.fillColor}
          fillType={row.fillType}
          size={16}
        />
      }
    >
      <Typography
        variant="body2"
        noWrap
        title={row.label}
        sx={{ lineHeight: `${FIELD_HEIGHT}px` }}
      >
        {row.label}
      </Typography>
    </RowLegendItem>
  );
}

// Shared row: icon | children (label cell) | legend button | manual qty + unit
// | qty button | eye.
function RowLegendItem({
  row,
  icon,
  isHidden,
  showQty,
  manualQty,
  isQtyHidden,
  onToggleQtyHidden,
  isRowHidden,
  onToggleRowHidden,
  onToggleHiddenInLegend,
  onManualQtyChange,
  children,
}) {
  // helpers

  const qtyIsShown = showQty && !isQtyHidden;

  // out of the legend: by the template / object flag or for this capture
  const isOut = isHidden || isRowHidden;

  const deviationLabel = getManualQtyDeviationLabel(
    manualQty,
    row.computedValue
  );

  // render

  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "flex-start",
        gap: 1,
        py: 0.25,
        opacity: isOut ? 0.5 : 1,
      }}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          width: 24,
          height: FIELD_HEIGHT,
          flexShrink: 0,
          filter: isOut ? "grayscale(100%)" : "none",
        }}
      >
        {icon}
      </Box>

      <Box sx={{ flex: 1, minWidth: 0 }}>{children}</Box>

      {/* legend button — removes the row from the legend of the capture */}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          height: FIELD_HEIGHT,
          flexShrink: 0,
        }}
      >
        <IconButton
          size="small"
          onClick={onToggleRowHidden}
          title={
            isRowHidden
              ? "Remettre la ligne dans la légende"
              : "Retirer la ligne de la légende"
          }
        >
          {isRowHidden ? (
            <PlaylistRemove sx={{ fontSize: 18, color: "text.disabled" }} />
          ) : (
            <PlaylistAddCheck sx={{ fontSize: 18 }} />
          )}
        </IconButton>
      </Box>

      {/* manual qty (placeholder = computed value) + deviation vs the
          computed value underneath once a manual value is set — blanked
          (kept in the layout) while the quantity of the row is hidden */}
      <Box
        sx={{
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-end",
          flexShrink: 0,
          visibility: qtyIsShown ? "visible" : "hidden",
        }}
      >
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 1,
            height: FIELD_HEIGHT,
          }}
        >
          <InputManualQty
            row={row}
            value={manualQty}
            onChange={onManualQtyChange}
          />
          <Typography
            variant="caption"
            color="text.secondary"
            title={`Calculé : ${row.computedLabel || "-"}`}
            sx={{ width: 22, flexShrink: 0 }}
          >
            {row.unit}
          </Typography>
        </Box>
        {Boolean(deviationLabel) && (
          <Typography
            variant="caption"
            color="text.secondary"
            title={`Écart par rapport à la valeur calculée (${
              row.computedLabel || "-"
            })`}
            sx={{ pr: "30px", lineHeight: 1.2 }}
          >
            {deviationLabel}
          </Typography>
        )}
      </Box>

      {/* qty button of the row — off with the legend-wide one */}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          height: FIELD_HEIGHT,
          flexShrink: 0,
        }}
      >
        <IconButton
          size="small"
          disabled={!showQty}
          onClick={onToggleQtyHidden}
          title={isQtyHidden ? "Afficher la quantité" : "Masquer la quantité"}
        >
          <Numbers
            sx={{
              fontSize: 16,
              color: qtyIsShown ? "action.active" : "text.disabled",
            }}
          />
        </IconButton>
      </Box>

      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          height: FIELD_HEIGHT,
          flexShrink: 0,
        }}
      >
        <IconButton
          size="small"
          onClick={onToggleHiddenInLegend}
          title={
            isHidden ? "Afficher dans la légende" : "Masquer de la légende"
          }
        >
          {isHidden ? (
            <VisibilityOff sx={{ fontSize: 16 }} />
          ) : (
            <Visibility sx={{ fontSize: 16 }} />
          )}
        </IconButton>
      </Box>
    </Box>
  );
}
