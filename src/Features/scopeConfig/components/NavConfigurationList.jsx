import {
  Box,
  List,
  ListSubheader,
  ListItemButton,
  ListItemIcon,
  ListItemText,
} from "@mui/material";
import {
  Storage,
  Dashboard,
  Draw,
  ViewInAr,
  Satellite as SatelliteIcon,
  ViewQuilt,
  DataObject,
  Extension,
} from "@mui/icons-material";

import IconCatStarEyes from "Features/icons/IconCatStarEyes";

import useAppConfig from "Features/appConfig/hooks/useAppConfig";

// Left summary column of the Configuration dialog. Sections top to bottom:
// Généralités (app-level entries always shown), Modules, Outils (both hidden
// without a selected scope), Éditeurs. `modules` / `tools` are the ENABLED ones only (filtered by
// PanelConfiguration), and `show3dEditor` follows the device 3D preference:
// the column mirrors what the app actually shows, a disabled entry is
// switched back on from the "Modules & outils" page.
export default function NavConfigurationList({
  modules,
  tools,
  show3dEditor,
  showScopeSections,
  selection,
  onSelect,
}) {
  // data

  const appConfig = useAppConfig();

  // helpers

  const isSelected = (type, key) =>
    selection.type === type && selection.key === key;

  // The Chat server connection only matters when the org offers a tool that
  // talks to the relay — CHAT, or IA (the AI sessions) —
  // (appConfig.features.tools allowlist, same gate as useRightPanelTools).
  const showChatConnection = (appConfig?.features?.tools ?? []).some((key) =>
    ["CHAT", "IA"].includes(key)
  );

  const editorItems = [
    { key: "EDITOR_2D", label: "Éditeur 2D", icon: <Draw fontSize="small" /> },
    ...(show3dEditor
      ? [
          {
            key: "EDITOR_3D",
            label: "Éditeur 3D",
            icon: <ViewInAr fontSize="small" />,
          },
        ]
      : []),
    {
      key: "SATELLITE",
      label: "Carte satellite",
      icon: <SatelliteIcon fontSize="small" />,
    },
  ];

  // render

  return (
    <Box sx={{ width: 260, minWidth: 260, overflowY: "auto" }}>
      <List dense>
        <ListSubheader disableSticky>Généralités</ListSubheader>
        {showScopeSections && (
          <ListItemButton
            selected={isSelected("GENERAL", "MODULES_TOOLS")}
            onClick={() => onSelect({ type: "GENERAL", key: "MODULES_TOOLS" })}
          >
            <ListItemIcon sx={{ minWidth: 36 }}>
              <Dashboard fontSize="small" />
            </ListItemIcon>
            <ListItemText primary="Modules & outils" />
          </ListItemButton>
        )}
        <ListItemButton
          selected={isSelected("GENERAL", "DATA_PREFS")}
          onClick={() => onSelect({ type: "GENERAL", key: "DATA_PREFS" })}
        >
          <ListItemIcon sx={{ minWidth: 36 }}>
            <Storage fontSize="small" />
          </ListItemIcon>
          <ListItemText primary="Données & préférences" />
        </ListItemButton>
        <ListItemButton
          selected={isSelected("GENERAL", "TITLE_BLOCKS")}
          onClick={() => onSelect({ type: "GENERAL", key: "TITLE_BLOCKS" })}
        >
          <ListItemIcon sx={{ minWidth: 36 }}>
            <ViewQuilt fontSize="small" />
          </ListItemIcon>
          <ListItemText primary="Cartouches" />
        </ListItemButton>
        <ListItemButton
          selected={isSelected("GENERAL", "REFERENTIALS")}
          onClick={() => onSelect({ type: "GENERAL", key: "REFERENTIALS" })}
        >
          <ListItemIcon sx={{ minWidth: 36 }}>
            <DataObject fontSize="small" />
          </ListItemIcon>
          <ListItemText primary="Référentiels" />
        </ListItemButton>
        <ListItemButton
          selected={isSelected("GENERAL", "PLUGINS")}
          onClick={() => onSelect({ type: "GENERAL", key: "PLUGINS" })}
        >
          <ListItemIcon sx={{ minWidth: 36 }}>
            <Extension fontSize="small" />
          </ListItemIcon>
          <ListItemText primary="Plugins" />
        </ListItemButton>
        {showChatConnection && (
          <ListItemButton
            selected={isSelected("GENERAL", "CHAT_CONNECTION")}
            onClick={() =>
              onSelect({ type: "GENERAL", key: "CHAT_CONNECTION" })
            }
          >
            <ListItemIcon sx={{ minWidth: 36 }}>
              <IconCatStarEyes fontSize="small" />
            </ListItemIcon>
            <ListItemText primary="Serveur Chat" />
          </ListItemButton>
        )}

        {showScopeSections && (
          <>
            <ListSubheader disableSticky>Modules</ListSubheader>
            {modules.map((m) => (
              <ListItemButton
                key={m.key}
                selected={isSelected("MODULE", m.key)}
                onClick={() => onSelect({ type: "MODULE", key: m.key })}
              >
                <ListItemIcon sx={{ minWidth: 36 }}>{m.icon}</ListItemIcon>
                <ListItemText primary={m.label} />
              </ListItemButton>
            ))}

            <ListSubheader disableSticky>Outils</ListSubheader>
            {tools.map((t) => (
              <ListItemButton
                key={t.key}
                selected={isSelected("TOOL", t.key)}
                onClick={() => onSelect({ type: "TOOL", key: t.key })}
              >
                <ListItemIcon sx={{ minWidth: 36 }}>{t.icon}</ListItemIcon>
                <ListItemText primary={t.label} />
              </ListItemButton>
            ))}
          </>
        )}

        <ListSubheader disableSticky>Éditeurs</ListSubheader>
        {editorItems.map((e) => (
          <ListItemButton
            key={e.key}
            selected={isSelected("EDITOR", e.key)}
            onClick={() => onSelect({ type: "EDITOR", key: e.key })}
          >
            <ListItemIcon sx={{ minWidth: 36 }}>{e.icon}</ListItemIcon>
            <ListItemText primary={e.label} />
          </ListItemButton>
        ))}
      </List>
    </Box>
  );
}
