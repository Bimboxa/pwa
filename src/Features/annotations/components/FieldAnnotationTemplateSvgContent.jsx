import { useRef, useState } from "react";

import { Box, Typography, IconButton, Button } from "@mui/material";
import { Delete } from "@mui/icons-material";

import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";
import ToggleSingleSelectorGeneric from "Features/layout/components/ToggleSingleSelectorGeneric";

import {
  getPointCornerRadius,
  isSquarePointVariant,
} from "Features/annotations/constants/pointVariants";
import getAnnotationSvgIcon, {
  DEFAULT_SVG_ICON_COLOR_MODE,
  SVG_ICON_SIZE_RATIO,
} from "Features/annotations/utils/getAnnotationSvgIcon";
import sanitizeSvgContent, {
  SVG_ICON_MAX_BYTES,
} from "Features/annotations/utils/sanitizeSvgContent";

const PREVIEW_PX = 56;

// Template-level "Contenu SVG" of a POINT: the pictogram file (drop zone /
// browse) and its colour (white / black / as drawn). The pictogram is drawn
// centred in the point's circle / square — see getAnnotationSvgIcon.
export default function FieldAnnotationTemplateSvgContent({
  annotationTemplate,
  onChange,
}) {
  // strings

  const titleS = "Contenu SVG";
  const dropS = "Déposer un fichier SVG";
  const browseS = "Parcourir";
  const replaceS = "Remplacer";
  const colorS = "Couleur";
  const invalidS = "Fichier SVG invalide ou trop volumineux";

  const colorOptions = [
    { key: "WHITE", label: "Blanc" },
    { key: "BLACK", label: "Noir" },
    { key: "ORIGIN", label: "Origine" },
  ];

  // data

  const inputRef = useRef(null);

  // state

  const [isDragOver, setIsDragOver] = useState(false);
  const [error, setError] = useState(null);

  // helpers

  const svgIcon = getAnnotationSvgIcon(annotationTemplate);
  const hasSvg = Boolean(svgIcon);
  const colorMode = svgIcon?.colorMode ?? DEFAULT_SVG_ICON_COLOR_MODE;
  const fillColor = annotationTemplate?.fillColor || "#2196f3";
  const variant = annotationTemplate?.variant;
  const isSquare = isSquarePointVariant(variant);
  const cornerRadiusPx = getPointCornerRadius(variant, PREVIEW_PX);
  const iconPx = PREVIEW_PX * SVG_ICON_SIZE_RATIO;

  // handlers

  async function handleFile(file) {
    if (!file) return;
    const isSvg =
      file.type === "image/svg+xml" || /\.svg$/i.test(file.name ?? "");
    if (!isSvg || file.size > SVG_ICON_MAX_BYTES) {
      setError(invalidS);
      return;
    }
    const content = sanitizeSvgContent(await file.text());
    if (!content) {
      setError(invalidS);
      return;
    }
    setError(null);
    onChange({
      ...annotationTemplate,
      svgIcon: { content, fileName: file.name, colorMode },
    });
  }

  function handleInputChange(e) {
    const file = e.target.files?.[0];
    e.target.value = ""; // so the same file can be picked again
    handleFile(file);
  }

  function handleDragOver(e) {
    e.preventDefault();
    setIsDragOver(true);
  }

  function handleDrop(e) {
    e.preventDefault();
    setIsDragOver(false);
    handleFile(e.dataTransfer.files?.[0]);
  }

  function handleDelete() {
    setError(null);
    // null (not a deleted key) so the update really clears the stored value.
    onChange({ ...annotationTemplate, svgIcon: null });
  }

  function handleColorModeChange(key) {
    if (!key || !hasSvg) return;
    onChange({
      ...annotationTemplate,
      svgIcon: {
        content: svgIcon.content,
        fileName: svgIcon.fileName,
        colorMode: key,
      },
    });
  }

  // render

  return (
    <WhiteSectionGeneric>
      <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
        <Typography variant="body2" sx={{ fontWeight: "bold" }}>
          {titleS}
        </Typography>

        <Box
          onDragOver={handleDragOver}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={handleDrop}
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 1.5,
            p: 1,
            minHeight: 80,
            borderRadius: 1.5,
            border: "2px dashed",
            borderColor: isDragOver ? "primary.main" : "divider",
            bgcolor: isDragOver ? "action.hover" : "transparent",
            transition: "border-color 0.15s, background-color 0.15s",
          }}
        >
          {hasSvg ? (
            <>
              {/* The point as drawn: shape + centred pictogram */}
              <Box
                sx={{
                  width: PREVIEW_PX,
                  height: PREVIEW_PX,
                  flexShrink: 0,
                  borderRadius: isSquare ? `${cornerRadiusPx}px` : "50%",
                  bgcolor: fillColor,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Box
                  component="img"
                  src={svgIcon.dataUrl}
                  alt=""
                  sx={{ width: iconPx, height: iconPx, display: "block" }}
                />
              </Box>
              <Typography
                variant="body2"
                color="text.secondary"
                noWrap
                sx={{ flex: 1, minWidth: 0 }}
              >
                {svgIcon.fileName ?? "SVG"}
              </Typography>
              <Button
                size="small"
                onClick={() => inputRef.current?.click()}
                sx={{ textTransform: "none", flexShrink: 0 }}
              >
                {replaceS}
              </Button>
              <IconButton size="small" onClick={handleDelete}>
                <Delete sx={{ fontSize: 18 }} />
              </IconButton>
            </>
          ) : (
            <>
              <Typography
                variant="body2"
                color="text.secondary"
                sx={{ flex: 1, textAlign: "center" }}
              >
                {dropS}
              </Typography>
              <Button
                size="small"
                onClick={() => inputRef.current?.click()}
                sx={{ textTransform: "none", flexShrink: 0 }}
              >
                {browseS}
              </Button>
            </>
          )}
        </Box>

        {error && (
          <Typography variant="caption" color="error">
            {error}
          </Typography>
        )}

        {hasSvg && (
          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            <Typography variant="body2" sx={{ fontWeight: "bold", flex: 1 }}>
              {colorS}
            </Typography>
            <ToggleSingleSelectorGeneric
              selectedKey={colorMode}
              options={colorOptions}
              onChange={handleColorModeChange}
            />
          </Box>
        )}
      </Box>

      <input
        ref={inputRef}
        type="file"
        accept=".svg,image/svg+xml"
        hidden
        onChange={handleInputChange}
      />
    </WhiteSectionGeneric>
  );
}
