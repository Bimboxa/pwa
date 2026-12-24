import { useMemo, useState } from "react";

import useAnnotationSpriteImage from "../hooks/useAnnotationSpriteImage";
import useAppConfig from "Features/appConfig/hooks/useAppConfig";

import {
  Autocomplete,
  Box,
  Checkbox,
  Chip,
  InputAdornment,
  Link,
  List,
  ListItemButton,
  ListSubheader,
  Menu,
  MenuItem,
  TextField,
  Typography,
} from "@mui/material";
import { ArrowDropDown, Close, Favorite, Search } from "@mui/icons-material";

import AnnotationTemplateIcon from "./AnnotationTemplateIcon";
import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";

import groupAnnotationTemplatesByGroupLabel from "../utils/groupAnnotationTemplatesByGroupLabel";

// « Bibliothèque » tab of the « Nouveau gabarit » dialog: a library is picked
// in the autocomplete field (type to filter — a text input, so the editor
// hotkeys stay quiet), optionally narrowed by the keyword chips of the
// pre-configured lists (appConfig
// features.annotationTemplatesLibraries.keywordsGroups); its templates,
// organized in the library's groups, are ticked one by one. The selection
// (template ids) is kept when the library changes, so templates of several
// libraries can be added at once.
// libraries: [{ key, name, keywords, isFavorite, templates }] sorted by name
// (useAnnotationTemplatesLibraries) — favorite listings carry a heart.
export default function SectionLibraryAnnotationTemplates({
  libraries,
  libraryKey,
  onLibraryKeyChange,
  selection,
  onSelectionChange,
}) {
  // strings

  const searchPlaceholderS = "Rechercher une bibliothèque...";
  const noOptionsS = "Aucune bibliothèque";
  const selectAllS = "Tout sélectionner";
  const unselectAllS = "Tout désélectionner";
  const noLibraryS = "Aucune bibliothèque disponible";

  // data

  const spriteImage = useAnnotationSpriteImage();
  const appConfig = useAppConfig();

  // state

  const [activeFilters, setActiveFilters] = useState({});
  const [menuAnchor, setMenuAnchor] = useState(null);
  const [menuGroup, setMenuGroup] = useState(null);

  // helpers - keyword chips

  const keywordsGroups =
    appConfig?.features?.annotationTemplatesLibraries?.keywordsGroups;

  const keywordValuesByGroup = useMemo(() => {
    const map = {};
    (keywordsGroups ?? []).forEach((group) => {
      map[group] = new Set();
    });
    (libraries ?? []).forEach((library) => {
      library.keywords?.forEach((keyword) => {
        const sepIndex = keyword.indexOf(":");
        if (sepIndex === -1) return;
        map[keyword.slice(0, sepIndex)]?.add(keyword.slice(sepIndex + 1));
      });
    });
    Object.keys(map).forEach((group) => {
      map[group] = [...map[group]].sort((a, b) => a.localeCompare(b, "fr"));
    });
    return map;
  }, [libraries, keywordsGroups]);

  // chips with nothing to pick are left out
  const chipGroups = (keywordsGroups ?? []).filter(
    (group) => keywordValuesByGroup[group]?.length > 0
  );

  // helpers - libraries

  const filteredLibraries = (libraries ?? []).filter((library) =>
    Object.entries(activeFilters).every(([group, value]) =>
      library.keywords?.includes(`${group}:${value}`)
    )
  );
  const activeLibrary =
    filteredLibraries.find((library) => library.key === libraryKey) ??
    filteredLibraries[0] ??
    null;

  const selectedIds = new Set(selection ?? []);
  const selectedCountByLibraryKey = {};
  (libraries ?? []).forEach((library) => {
    selectedCountByLibraryKey[library.key] = library.templates.filter((t) =>
      selectedIds.has(t.id)
    ).length;
  });

  // helpers - templates of the library, with its group headers

  const libraryTemplates = activeLibrary?.templates ?? [];
  const rows = groupAnnotationTemplatesByGroupLabel(libraryTemplates);
  const allSelected =
    libraryTemplates.length > 0 &&
    libraryTemplates.every((t) => selectedIds.has(t.id));

  // handlers

  function handleChipClick(event, group) {
    if (activeFilters[group]) {
      setActiveFilters((prev) => {
        const next = { ...prev };
        delete next[group];
        return next;
      });
    } else {
      setMenuAnchor(event.currentTarget);
      setMenuGroup(group);
    }
  }

  function handleMenuSelect(group, value) {
    setActiveFilters((prev) => ({ ...prev, [group]: value }));
    handleMenuClose();
  }

  function handleMenuClose() {
    setMenuAnchor(null);
    setMenuGroup(null);
  }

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

  if (!libraries?.length) {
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
        <Autocomplete
          size="small"
          fullWidth
          disableClearable
          openOnFocus
          selectOnFocus
          handleHomeEndKeys
          options={filteredLibraries}
          value={activeLibrary}
          onChange={(e, library) => library && onLibraryKeyChange(library.key)}
          getOptionLabel={(library) => library?.name ?? ""}
          isOptionEqualToValue={(option, value) => option.key === value?.key}
          noOptionsText={noOptionsS}
          renderOption={(optionProps, library) => {
            // two libraries can share a name: keyed by library, not by label
            const props = { ...optionProps };
            delete props.key;
            return (
              <Box
                component="li"
                key={library.key}
                {...props}
                sx={{ display: "flex", alignItems: "center", gap: 1 }}
              >
                <Typography
                  variant="body2"
                  noWrap
                  sx={{ flex: 1, minWidth: 0 }}
                >
                  {library.name}
                </Typography>
                {selectedCountByLibraryKey[library.key] > 0 && (
                  <Typography variant="caption" color="text.secondary">
                    {selectedCountByLibraryKey[library.key]}
                  </Typography>
                )}
                {library.isFavorite && (
                  <Favorite sx={{ fontSize: 14, color: "text.disabled" }} />
                )}
              </Box>
            );
          }}
          renderInput={(params) => (
            <TextField
              {...params}
              placeholder={searchPlaceholderS}
              slotProps={{
                input: {
                  ...params.InputProps,
                  startAdornment: (
                    <InputAdornment position="start">
                      <Search fontSize="small" />
                    </InputAdornment>
                  ),
                },
              }}
            />
          )}
        />

        {chipGroups.length > 0 && (
          <Box sx={{ pt: 1, display: "flex", gap: 0.5, flexWrap: "wrap" }}>
            {chipGroups.map((group) => {
              const isActive = Boolean(activeFilters[group]);
              return (
                <Chip
                  key={group}
                  label={isActive ? activeFilters[group] : group}
                  size="small"
                  onClick={(e) => handleChipClick(e, group)}
                  onDelete={
                    isActive ? () => handleChipClick(null, group) : undefined
                  }
                  deleteIcon={isActive ? <Close fontSize="small" /> : undefined}
                  icon={!isActive ? <ArrowDropDown /> : undefined}
                  variant={isActive ? "filled" : "outlined"}
                  color={isActive ? "primary" : "default"}
                />
              );
            })}
            <Menu
              anchorEl={menuAnchor}
              open={Boolean(menuAnchor)}
              onClose={handleMenuClose}
            >
              {menuGroup &&
                keywordValuesByGroup[menuGroup]?.map((value) => (
                  <MenuItem
                    key={value}
                    dense
                    onClick={() => handleMenuSelect(menuGroup, value)}
                  >
                    {value}
                  </MenuItem>
                ))}
            </Menu>
          </Box>
        )}
      </WhiteSectionGeneric>

      <WhiteSectionGeneric>
        {activeLibrary ? (
          <>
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
            <List
              dense
              disablePadding
              sx={{ maxHeight: 360, overflow: "auto" }}
            >
              {rows.map((row, index) => {
                if (row.isGroupHeader) {
                  return (
                    <ListSubheader
                      key={`group_${index}`}
                      disableGutters
                      sx={{
                        lineHeight: "28px",
                        px: 0.5,
                        typography: "caption",
                        fontWeight: "bold",
                      }}
                    >
                      {row.groupLabel}
                    </ListSubheader>
                  );
                }
                if (row.isGroupDivider || row.isDivider) {
                  return (
                    <Box
                      key={`divider_${index}`}
                      sx={{
                        my: 0.5,
                        borderTop: (theme) =>
                          `1px solid ${theme.palette.divider}`,
                      }}
                    />
                  );
                }
                return (
                  <ListItemButton
                    key={row.id}
                    disableGutters
                    onClick={() => handleToggle(row)}
                    sx={{ px: 0.5, py: 0, gap: 1 }}
                  >
                    <Checkbox
                      size="small"
                      edge="start"
                      checked={selectedIds.has(row.id)}
                      tabIndex={-1}
                      disableRipple
                      sx={{ p: 0.5, ml: 0 }}
                    />
                    <AnnotationTemplateIcon
                      template={row}
                      spriteImage={spriteImage}
                      use3D={false}
                    />
                    <Typography variant="body2" noWrap sx={{ minWidth: 0 }}>
                      {row.label}
                    </Typography>
                  </ListItemButton>
                );
              })}
            </List>
          </>
        ) : (
          <Typography variant="body2" color="text.secondary">
            {noOptionsS}
          </Typography>
        )}
      </WhiteSectionGeneric>
    </Box>
  );
}
