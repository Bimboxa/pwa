import { useRef, useState } from "react";

import PropTypes from "prop-types";

import { Box, CircularProgress, IconButton, InputBase } from "@mui/material";
import { Add as AddIcon } from "@mui/icons-material";

import ListPromptIaFiles from "Features/promptIa/components/ListPromptIaFiles";

const ACCEPT = ".zip,.json,.txt,application/zip,application/json,text/plain";

// Result field of the « Prompt IA » tool of the SCOPE module, same box as the
// context field (FieldPromptIaContext): the answer of the AI chat is pasted
// as text, or given as a file (zip / .json) — dropped anywhere on the box,
// pasted, or picked with the « + ». A file replaces the text area by its row.
export default function FieldPromptIaScopeResult({
  value,
  onChange,
  file,
  onFile,
  placeholder,
  loading = false,
  disabled = false,
}) {
  // strings

  const pickS = "Choisir un fichier";

  // state

  const [dragOver, setDragOver] = useState(false);
  const dragDepth = useRef(0);
  const inputRef = useRef(null);

  // helpers

  const hasFiles = (e) =>
    Array.from(e.dataTransfer?.types ?? []).includes("Files");

  // handlers

  function handleDragEnter(e) {
    if (disabled || !hasFiles(e)) return;
    dragDepth.current += 1;
    setDragOver(true);
  }

  function handleDragLeave(e) {
    if (disabled || !hasFiles(e)) return;
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragOver(false);
  }

  function handleDragOver(e) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.stopPropagation();
  }

  function handleDrop(e) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepth.current = 0;
    setDragOver(false);
    const dropped = Array.from(e.dataTransfer.files ?? [])[0];
    if (!disabled && dropped) onFile(dropped);
  }

  function handlePaste(e) {
    const pasted = Array.from(e.clipboardData?.files ?? [])[0];
    if (disabled || !pasted) return;
    e.preventDefault();
    onFile(pasted);
  }

  function handlePicked(e) {
    const picked = Array.from(e.currentTarget.files ?? [])[0];
    // same file picked twice in a row must trigger a change again
    e.currentTarget.value = "";
    if (picked) onFile(picked);
  }

  // render

  return (
    <Box
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
      sx={{
        width: 1,
        display: "flex",
        flexDirection: "column",
        gap: 0.5,
        px: 1.5,
        pt: 1,
        pb: 0.5,
        border: dragOver ? "1.5px dashed" : "1px solid",
        borderColor: dragOver ? "secondary.main" : "divider",
        borderRadius: "12px",
        bgcolor: dragOver ? "action.hover" : "background.paper",
        transition: "border-color 120ms",
        "&:focus-within": {
          borderColor: dragOver ? "secondary.main" : "text.secondary",
        },
        opacity: disabled ? 0.6 : 1,
      }}
    >
      {file ? (
        <ListPromptIaFiles
          items={[{ key: "result", label: file.name, sizeBytes: file.size }]}
          onRemove={() => onFile(null)}
          disabled={disabled}
        />
      ) : (
        <InputBase
          multiline
          minRows={3}
          maxRows={6}
          fullWidth
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          // keep the app's plain-letter hotkeys away from the text
          onKeyDown={(e) => e.key !== "Escape" && e.stopPropagation()}
          onKeyUp={(e) => e.stopPropagation()}
          onPaste={handlePaste}
          disabled={disabled}
          inputProps={{ "aria-label": placeholder, spellCheck: false }}
          sx={{ py: "3px", fontSize: 14, lineHeight: 1.5 }}
        />
      )}

      <Box sx={{ display: "flex", alignItems: "center", minHeight: 28 }}>
        <input
          ref={inputRef}
          type="file"
          hidden
          accept={ACCEPT}
          onChange={handlePicked}
        />
        <IconButton
          size="small"
          aria-label={pickS}
          title={pickS}
          onClick={() => inputRef.current?.click()}
          disabled={disabled || loading}
          sx={{
            ml: "-4px",
            width: 26,
            height: 26,
            borderRadius: "8px",
            color: "text.secondary",
            "&:hover": { color: "text.primary" },
          }}
        >
          {loading ? (
            <CircularProgress size={14} color="inherit" />
          ) : (
            <AddIcon sx={{ fontSize: 18 }} />
          )}
        </IconButton>
      </Box>
    </Box>
  );
}

FieldPromptIaScopeResult.propTypes = {
  value: PropTypes.string,
  onChange: PropTypes.func.isRequired,
  file: PropTypes.object,
  onFile: PropTypes.func.isRequired,
  placeholder: PropTypes.string,
  loading: PropTypes.bool,
  disabled: PropTypes.bool,
};
