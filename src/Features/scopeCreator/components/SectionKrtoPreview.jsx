import {
  Box,
  Button,
  CircularProgress,
  Divider,
  IconButton,
  TextField,
  Typography,
} from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";

import AnnotationTemplateIcon from "Features/annotations/components/AnnotationTemplateIcon";
import groupAnnotationTemplatesByGroupLabel from "Features/annotations/utils/groupAnnotationTemplatesByGroupLabel";
import hatchedIllustrationSx from "../utils/hatchedIllustrationSx";

/*
 * Right side of the recap: the annotation templates panel (left, like the
 * app's Dessin panel — libraries removable, empty listings addable; the
 * listings brought in from the « Krto source » come first, read-only) and the
 * configuration's illustration (right). The image url is resolved lazily by
 * the parent; while it loads (or when the configuration has none) the slot
 * shows the hatched placeholder with the configuration code.
 */
export default function SectionKrtoPreview({
  libraries,
  // listings ticked in the « Krto source » section ({ key, name, templates })
  sourceLibraries,
  sourceLabel,
  // listings a plugin of the configuration creates itself ({ key, name,
  // templates }): read-only cards tagged `pluginLabel`
  pluginLibraries,
  pluginLabel,
  onRemoveLibrary,
  extraAnnotationListings,
  onExtraAnnotationListingsChange,
  onAddListingClick,
  imageUrl,
  imageLoading,
  imageAlt,
  code,
  // read-only preview (Prompt IA: the listings come from the AI's answer):
  // no "+ Ajouter", no remove buttons, dedicated helper / empty texts
  readOnly = false,
  helper,
  emptyLabel,
  // replaces the illustration slot (Prompt IA: the request card)
  sideNode = null,
}) {
  // strings

  const titleS = "Gabarits";
  const helperS =
    helper ??
    "Ces listes seront ajoutées au Krto, prêtes à annoter. Vous pourrez en retirer ensuite.";
  const noLibrariesS = emptyLabel ?? "Aucun gabarit";
  const addListingS = "+ Ajouter";
  const newListingPlaceholderS = "Nom de la liste";

  // helpers

  const _extraListings = extraAnnotationListings ?? [];
  const _sourceLibraries = sourceLibraries ?? [];

  // handlers

  function handleExtraListingChange(index, value) {
    onExtraAnnotationListingsChange(
      _extraListings.map((l, i) => (i === index ? { ...l, name: value } : l))
    );
  }

  function handleRemoveExtraListing(index) {
    onExtraAnnotationListingsChange(
      _extraListings.filter((l, i) => i !== index)
    );
  }

  // render

  function renderLibraryCard(library, isSource, tagLabel = sourceLabel) {
    return (
      <Box
        key={library.key}
        sx={{
          border: "1px solid",
          borderColor: isSource ? "listingFromOtherScope.main" : "divider",
          borderRadius: 2,
          bgcolor: "background.paper",
          p: 1.5,
        }}
      >
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            mb: 0.5,
          }}
        >
          <Typography variant="body2" noWrap sx={{ fontWeight: 700 }}>
            {library.name}
          </Typography>
          {isSource
            ? tagLabel && (
                <Typography
                  variant="caption"
                  noWrap
                  sx={{
                    flexShrink: 0,
                    ml: 1,
                    px: 0.75,
                    borderRadius: 1,
                    fontWeight: 600,
                    bgcolor: "listingFromOtherScope.main",
                    color: "listingFromOtherScope.contrastText",
                  }}
                >
                  {tagLabel}
                </Typography>
              )
            : !readOnly && (
                <IconButton
                  size="small"
                  onClick={() => onRemoveLibrary(library.key)}
                  sx={{ color: "text.secondary", p: 0.25 }}
                >
                  <CloseIcon sx={{ fontSize: 16 }} />
                </IconButton>
              )}
        </Box>
        {groupAnnotationTemplatesByGroupLabel(library.templates).map(
          (item, index) => {
            if (item.isGroupDivider) {
              return <Divider key={`divider-${index}`} sx={{ my: 0.5 }} />;
            }
            if (item.isGroupHeader) {
              return (
                <Typography
                  key={`group-${index}`}
                  variant="caption"
                  sx={{
                    display: "block",
                    pt: index > 0 ? 1 : 0.25,
                    pb: 0.5,
                    color: "text.secondary",
                    textTransform: "uppercase",
                    fontWeight: 600,
                    fontSize: "0.7rem",
                    letterSpacing: 0.5,
                  }}
                >
                  {item.groupLabel}
                </Typography>
              );
            }
            return (
              <Box
                key={index}
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: 1,
                  py: 0.5,
                }}
              >
                <AnnotationTemplateIcon template={item} size={16} />
                <Typography variant="body2" noWrap>
                  {item.label}
                </Typography>
              </Box>
            );
          }
        )}
      </Box>
    );
  }

  return (
    <Box
      sx={{
        flexGrow: 1,
        display: "flex",
        flexDirection: "column",
        minWidth: 0,
        minHeight: 0,
      }}
    >
      <Box sx={{ display: "flex", flexGrow: 1, minWidth: 0, minHeight: 0 }}>
        {/* templates panel — left, like the app's Dessin panel */}
        <Box
          sx={{
            width: 300,
            flexShrink: 0,
            p: 2,
            overflow: "auto",
            display: "flex",
            flexDirection: "column",
            gap: 1.5,
          }}
        >
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <Typography variant="body1" sx={{ fontWeight: 700 }}>
              {titleS}
            </Typography>
            {!readOnly && (
              <Button
                size="small"
                color="secondary"
                onClick={onAddListingClick}
                sx={{ minWidth: 0 }}
              >
                {addListingS}
              </Button>
            )}
          </Box>

          {(libraries ?? []).length === 0 &&
          _sourceLibraries.length === 0 &&
          _extraListings.length === 0 ? (
            <Box
              sx={{
                border: "1px solid",
                borderColor: "divider",
                borderRadius: 2,
                bgcolor: "background.paper",
                py: 2,
                textAlign: "center",
              }}
            >
              <Typography variant="body2" sx={{ color: "text.secondary" }}>
                {noLibrariesS}
              </Typography>
            </Box>
          ) : (
            <Typography variant="caption" sx={{ color: "text.secondary" }}>
              {helperS}
            </Typography>
          )}

          {_sourceLibraries.map((library) => renderLibraryCard(library, true))}

          {(pluginLibraries ?? []).map((library) =>
            renderLibraryCard(library, true, pluginLabel)
          )}

          {(libraries ?? []).map((library) =>
            renderLibraryCard(library, false)
          )}

          {_extraListings.map((listing, index) => (
            <Box
              key={index}
              sx={{
                border: "1px solid",
                borderColor: "divider",
                borderRadius: 2,
                bgcolor: "background.paper",
                p: 1.5,
                display: "flex",
                alignItems: "center",
                gap: 0.5,
              }}
            >
              <TextField
                value={listing.name}
                onChange={(e) =>
                  handleExtraListingChange(index, e.target.value)
                }
                placeholder={newListingPlaceholderS}
                size="small"
                fullWidth
              />
              <IconButton
                size="small"
                onClick={() => handleRemoveExtraListing(index)}
                sx={{ color: "text.secondary", p: 0.25 }}
              >
                <CloseIcon sx={{ fontSize: 16 }} />
              </IconButton>
            </Box>
          ))}
        </Box>

        {/* right slot — the side node when given, else the illustration
            (one image per configuration) */}
        {sideNode ? (
          <Box
            sx={{
              flexGrow: 1,
              minWidth: 0,
              minHeight: 0,
              overflow: "auto",
              p: 2,
              pl: 0,
            }}
          >
            {sideNode}
          </Box>
        ) : (
          <Box
            sx={{
              flexGrow: 1,
              m: 2,
              ml: 0,
              minWidth: 0,
              minHeight: 0,
              borderRadius: 2,
              border: "1px solid",
              borderColor: "divider",
              bgcolor: "background.paper",
              overflow: "hidden",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              ...(!imageUrl && hatchedIllustrationSx),
            }}
          >
            {imageUrl ? (
              <Box
                component="img"
                src={imageUrl}
                alt={imageAlt ?? ""}
                loading="lazy"
                decoding="async"
                sx={{ width: 1, height: 1, objectFit: "contain" }}
              />
            ) : imageLoading ? (
              <CircularProgress size={20} color="secondary" />
            ) : (
              code && (
                <Typography
                  sx={{
                    fontFamily: "monospace",
                    fontSize: 13,
                    letterSpacing: "0.2em",
                    color: "text.secondary",
                  }}
                >
                  {code}
                </Typography>
              )
            )}
          </Box>
        )}
      </Box>
    </Box>
  );
}
