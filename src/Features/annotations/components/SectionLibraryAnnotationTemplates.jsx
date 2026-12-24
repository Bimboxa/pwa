import useAnnotationSpriteImage from "../hooks/useAnnotationSpriteImage";

import {
  Box,
  Checkbox,
  Link,
  List,
  ListItemButton,
  ListSubheader,
  MenuItem,
  Select,
  Typography,
} from "@mui/material";

import AnnotationTemplateIcon from "./AnnotationTemplateIcon";
import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";

// « Bibliothèque » tab of the « Nouveau gabarit » dialog: one library is
// picked in the selector, its templates are ticked one by one. The selection
// (template ids) is kept when the library changes, so templates of several
// libraries can be added at once.
// annotationTemplates: flat library templates, each with an `id` and its
// library name in `group` (useAnnotationTemplatesFromLibrary, addId).
export default function SectionLibraryAnnotationTemplates({
  annotationTemplates,
  libraryName,
  onLibraryNameChange,
  selection,
  onSelectionChange,
}) {
  // strings

  const libraryS = "Bibliothèque";
  const selectAllS = "Tout sélectionner";
  const unselectAllS = "Tout désélectionner";
  const noLibraryS = "Aucune bibliothèque disponible";

  // data

  const spriteImage = useAnnotationSpriteImage();

  // helpers

  const templates = annotationTemplates ?? [];
  const libraryNames = [...new Set(templates.map((t) => t.group))];
  const activeLibraryName = libraryNames.includes(libraryName)
    ? libraryName
    : (libraryNames[0] ?? "");
  const libraryTemplates = templates.filter(
    (t) => t.group === activeLibraryName
  );
  const selectedIds = new Set(selection ?? []);
  const allSelected =
    libraryTemplates.length > 0 &&
    libraryTemplates.every((t) => selectedIds.has(t.id));

  const countByLibraryName = {};
  templates.forEach((t) => {
    if (selectedIds.has(t.id))
      countByLibraryName[t.group] = (countByLibraryName[t.group] ?? 0) + 1;
  });

  // handlers

  function handleToggle(template) {
    if (selectedIds.has(template.id)) {
      onSelectionChange((selection ?? []).filter((id) => id !== template.id));
    } else {
      onSelectionChange([...(selection ?? []), template.id]);
    }
  }

  function handleToggleAll() {
    const libraryIds = libraryTemplates.map((t) => t.id);
    const others = (selection ?? []).filter((id) => !libraryIds.includes(id));
    onSelectionChange(allSelected ? others : [...others, ...libraryIds]);
  }

  // render

  if (libraryNames.length === 0) {
    return (
      <Box sx={{ p: 2 }}>
        <Typography variant="body2" color="text.secondary">
          {noLibraryS}
        </Typography>
      </Box>
    );
  }

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 1, p: 1 }}>
      <WhiteSectionGeneric>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <Typography variant="body2" sx={{ fontWeight: "bold" }} noWrap>
            {libraryS}
          </Typography>
          <Select
            size="small"
            value={activeLibraryName}
            onChange={(e) => onLibraryNameChange(e.target.value)}
            sx={{ flex: 1, minWidth: 0, typography: "body2" }}
            MenuProps={{ slotProps: { paper: { sx: { maxHeight: 400 } } } }}
          >
            {libraryNames.map((name) => (
              <MenuItem key={name} value={name} dense>
                <Typography variant="body2" noWrap sx={{ flex: 1 }}>
                  {name}
                </Typography>
                {countByLibraryName[name] > 0 && (
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ ml: 1 }}
                  >
                    {countByLibraryName[name]}
                  </Typography>
                )}
              </MenuItem>
            ))}
          </Select>
        </Box>
      </WhiteSectionGeneric>

      <WhiteSectionGeneric>
        <Box sx={{ display: "flex", justifyContent: "flex-end", px: 0.5 }}>
          <Link
            component="button"
            type="button"
            variant="caption"
            underline="hover"
            onClick={handleToggleAll}
          >
            {allSelected ? unselectAllS : selectAllS}
          </Link>
        </Box>
        <List dense disablePadding sx={{ maxHeight: 360, overflow: "auto" }}>
          {libraryTemplates.map((template, index) => {
            const groupLabel = template.groupLabel ?? "";
            const previousGroupLabel =
              libraryTemplates[index - 1]?.groupLabel ?? "";
            const showGroup =
              Boolean(groupLabel) &&
              (index === 0 || groupLabel !== previousGroupLabel);
            return (
              <Box key={template.id}>
                {showGroup && (
                  <ListSubheader
                    disableGutters
                    sx={{ lineHeight: "28px", px: 0.5, typography: "caption" }}
                  >
                    {groupLabel}
                  </ListSubheader>
                )}
                <ListItemButton
                  disableGutters
                  onClick={() => handleToggle(template)}
                  sx={{ px: 0.5, py: 0, gap: 1 }}
                >
                  <Checkbox
                    size="small"
                    edge="start"
                    checked={selectedIds.has(template.id)}
                    tabIndex={-1}
                    disableRipple
                    sx={{ p: 0.5, ml: 0 }}
                  />
                  <AnnotationTemplateIcon
                    template={template}
                    spriteImage={spriteImage}
                    use3D={false}
                  />
                  <Typography variant="body2" noWrap sx={{ minWidth: 0 }}>
                    {template.label}
                  </Typography>
                </ListItemButton>
              </Box>
            );
          })}
        </List>
      </WhiteSectionGeneric>
    </Box>
  );
}
