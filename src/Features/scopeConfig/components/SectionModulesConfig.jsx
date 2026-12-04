import { useSelector } from "react-redux";

import { LOCKED_MODULE_KEYS } from "Features/viewers/hooks/useViewers";
import {
  PINNED_BOTTOM_MODULE_KEYS,
  PINNED_TOP_MODULE_KEYS,
} from "Features/viewers/utils/sortModulesByOrder";

import useScopeConfigActions from "../hooks/useScopeConfigActions";
import {
  selectDisabledModuleKeys,
  selectEnabledPluginModuleKeys,
} from "../utils/scopeConfigSelectors";

import { Box, Typography } from "@mui/material";

import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";
import WhiteSectionTitle from "Features/form/components/WhiteSectionTitle";

import ListSortableSwitchConfig from "./ListSortableSwitchConfig";

// "Modules" section of the Modules & outils page: the modules of the left
// band (locked and disabled ones included, already in the scope order —
// useViewers applies scopeConfigs.moduleOrder on every path) as one list.
// The switch toggles the per-scope activation, the handle persists the
// per-scope order of the band. Locked modules (Fonds de plan, Dessin) never
// toggle; the pinned SCOPE (top) and Viewer (bottom) modules are not
// draggable.
export default function SectionModulesConfig({ modules, onOpenSettings }) {
  // strings

  const titleS = "Modules";
  const helperS = "Bandeau de gauche.";

  // data

  const disabledModuleKeys = useSelector(selectDisabledModuleKeys);
  const enabledPluginModuleKeys = useSelector(selectEnabledPluginModuleKeys);
  const { toggleModule, setModuleOrder } = useScopeConfigActions();

  // helpers

  const items = modules.map((m) => {
    const locked = LOCKED_MODULE_KEYS.has(m.key);
    let pin;
    if (PINNED_TOP_MODULE_KEYS.includes(m.key)) pin = "top";
    else if (PINNED_BOTTOM_MODULE_KEYS.includes(m.key)) pin = "bottom";
    return {
      key: m.key,
      icon: m.icon,
      label: m.label,
      pin,
      pinTooltip:
        pin === "bottom"
          ? "Toujours en bas du bandeau"
          : "Toujours en haut du bandeau",
      checked: m.isPlugin
        ? enabledPluginModuleKeys.includes(m.key)
        : locked || !disabledModuleKeys.includes(m.key),
      switchDisabled: locked,
      switchTooltip: locked ? "Toujours actif" : undefined,
    };
  });

  // render

  return (
    <WhiteSectionGeneric>
      <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
        <Box>
          <WhiteSectionTitle>{titleS}</WhiteSectionTitle>
          <Typography variant="caption" color="text.secondary">
            {helperS}
          </Typography>
        </Box>

        <ListSortableSwitchConfig
          items={items}
          onToggle={toggleModule}
          onOpenSettings={onOpenSettings}
          onOrderChange={setModuleOrder}
        />
      </Box>
    </WhiteSectionGeneric>
  );
}
