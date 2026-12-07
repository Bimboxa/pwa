import { useEffect, useState } from "react";

import useUpdateAnnotation from "Features/annotations/hooks/useUpdateAnnotation";

import {
  Box,
  Chip,
  InputAdornment,
  MenuItem,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";

import { CardPluginObjectSection } from "./BoxPluginObjectProperties";

import useAnnotationPluginObject from "../hooks/useAnnotationPluginObject";
import { coercePluginFieldValue } from "../utils/sanitizePluginTemplatesSpec";

const NONE = "";

// One field of the plugin's list. Text and number commit on blur / Enter so a
// value being typed is not stored at every key stroke.
function FieldPlugin({ field, value, onCommit }) {
  // state

  const [draft, setDraft] = useState(value ?? NONE);
  useEffect(() => setDraft(value ?? NONE), [value]);

  // helpers

  const placeholder =
    field.defaultValue !== null && field.defaultValue !== undefined
      ? String(field.defaultValue)
      : undefined;
  const adornment = field.unit
    ? {
        input: {
          endAdornment: (
            <InputAdornment position="end">{field.unit}</InputAdornment>
          ),
        },
      }
    : undefined;

  // handlers

  function commit(raw) {
    const next = coercePluginFieldValue(field, raw);
    setDraft(next ?? NONE);
    if (next !== (value ?? null)) onCommit(next);
  }

  // render

  if (field.type === "boolean")
    return (
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Typography variant="body2">{field.label}</Typography>
        <Switch
          size="small"
          checked={Boolean(value)}
          onChange={(e) => commit(e.target.checked)}
        />
      </Box>
    );

  if (field.type === "select")
    return (
      <TextField
        select
        fullWidth
        size="small"
        label={field.label}
        value={field.options?.includes(value) ? value : NONE}
        onChange={(e) => commit(e.target.value)}
        slotProps={{ inputLabel: { shrink: true }, select: { displayEmpty: true } }}
      >
        <MenuItem value={NONE}>
          <Typography variant="body2" color="text.secondary">
            {placeholder ?? "—"}
          </Typography>
        </MenuItem>
        {(field.options ?? []).map((option) => (
          <MenuItem key={option} value={option}>
            {option}
          </MenuItem>
        ))}
      </TextField>
    );

  return (
    <TextField
      fullWidth
      size="small"
      label={field.label}
      value={draft}
      placeholder={placeholder}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => commit(draft)}
      onKeyDown={(e) => {
        // keep the editors' plain-letter hotkeys out of the field
        e.stopPropagation();
        if (e.key === "Enter") e.target.blur();
      }}
      slotProps={{
        inputLabel: { shrink: true },
        htmlInput:
          field.type === "number" ? { inputMode: "decimal" } : undefined,
        ...adornment,
      }}
    />
  );
}

const STATUS_COLOR = {
  ok: "success",
  warn: "warning",
  ko: "error",
  pending: "default",
  none: "default",
};

// Read-only: the plugin's verdict for this annotation and its key figures.
function BlockPluginResult({ result }) {
  return (
    <Box sx={{ mb: 2 }}>
      {result.label && (
        <Chip
          size="small"
          color={STATUS_COLOR[result.status] ?? "default"}
          label={result.label}
          sx={{ mb: result.values?.length ? 1 : 0, maxWidth: 1 }}
        />
      )}
      {(result.values ?? []).map((item) => (
        <Box
          key={item.label}
          sx={{ display: "flex", justifyContent: "space-between", gap: 1 }}
        >
          <Typography variant="caption" color="text.secondary" noWrap>
            {item.label}
          </Typography>
          <Typography
            variant="caption"
            noWrap
            sx={{
              fontWeight: 600,
              color: ["ok", "warn", "ko"].includes(item.status)
                ? `${STATUS_COLOR[item.status]}.main`
                : "text.primary",
            }}
          >
            {typeof item.value === "number"
              ? item.value.toLocaleString("fr-FR", { maximumFractionDigits: 3 })
              : item.value}
            {item.unit ? ` ${item.unit}` : ""}
          </Typography>
        </Box>
      ))}
    </Box>
  );
}

// Properties a PLUGIN defines for the annotations of its templates
// (Features/plugins): the field list is the template's `pluginFields`, the
// values live in `annotation.pluginProps[pluginKey]` and are read back by
// the plugin (annotations.query → `props`). Self-hiding for every other
// annotation. Content of the plugin object's own tab in the properties panel
// (SectionAnnotationPropertiesBody), which carries the name.
export default function SectionAnnotationPluginFields({ annotation }) {
  // data

  const pluginObject = useAnnotationPluginObject(annotation);
  const pluginKey = pluginObject?.pluginKey;
  const fields = pluginObject?.fields;
  const updateAnnotation = useUpdateAnnotation();

  // helpers

  const values = annotation?.pluginProps?.[pluginKey] ?? {};
  // What the plugin computed from these values (annotations.setResults).
  const result = annotation?.pluginResults?.[pluginKey];

  // handlers

  function handleCommit(field, value) {
    const next = { ...values };
    if (value === null) delete next[field.key];
    else next[field.key] = value;
    updateAnnotation({
      id: annotation.id,
      pluginProps: { ...(annotation.pluginProps ?? {}), [pluginKey]: next },
    });
  }

  // render

  if (!pluginObject || (!fields.length && !result)) return null;

  return (
    <CardPluginObjectSection>
      {result && <BlockPluginResult result={result} />}
      <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
        {fields.map((field) => (
          <Tooltip
            key={field.key}
            title={field.help ?? ""}
            placement="left"
            enterDelay={600}
          >
            <Box>
              <FieldPlugin
                field={field}
                value={values[field.key]}
                onCommit={(value) => handleCommit(field, value)}
              />
            </Box>
          </Tooltip>
        ))}
      </Box>
    </CardPluginObjectSection>
  );
}
