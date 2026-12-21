// Size of the buttons of the commands toolbar (CommandsToolbar), chosen in
// the « Commandes » dialog (commandsToolbar.buttonSize, localStorage).
// SMALL is the historical look and the default.
//
// The toolbar root publishes the metrics of the chosen size as CSS custom
// properties (getCommandButtonSizeVars); every button of the row reads them
// through the COMMAND_BUTTON_* values below, whose fallbacks are the SMALL
// metrics. The same button rendered outside the toolbar row (menus and
// popovers are portaled out of it, phone sheet) therefore keeps the small
// look without any prop drilling.
export const COMMAND_BUTTON_SIZE_SMALL = "SMALL";
export const COMMAND_BUTTON_SIZE_MEDIUM = "MEDIUM";
export const COMMAND_BUTTON_SIZE_LARGE = "LARGE";

export const DEFAULT_COMMAND_BUTTON_SIZE = COMMAND_BUTTON_SIZE_SMALL;

// All values in px.
// - icon / padding: the square command button (icon + 2 × padding);
// - arrowWidth / arrowHeight / arrowIcon: the narrow arrow of a split button;
// - hotkey / hotkeyFont: the boxed hotkey letter on the button's corner.
const METRICS_BY_SIZE = {
  [COMMAND_BUTTON_SIZE_SMALL]: {
    icon: 18,
    padding: 5,
    arrowWidth: 14,
    arrowHeight: 30,
    arrowIcon: 16,
    hotkey: 12,
    hotkeyFont: 8,
  },
  [COMMAND_BUTTON_SIZE_MEDIUM]: {
    icon: 22,
    padding: 6,
    arrowWidth: 16,
    arrowHeight: 36,
    arrowIcon: 18,
    hotkey: 14,
    hotkeyFont: 9,
  },
  [COMMAND_BUTTON_SIZE_LARGE]: {
    icon: 26,
    padding: 7,
    arrowWidth: 18,
    arrowHeight: 42,
    arrowIcon: 20,
    hotkey: 16,
    hotkeyFont: 10,
  },
};

// Ordered options of the size selector of the « Commandes » dialog.
export const COMMAND_BUTTON_SIZES = [
  { key: COMMAND_BUTTON_SIZE_SMALL, label: "Petit" },
  { key: COMMAND_BUTTON_SIZE_MEDIUM, label: "Moyen" },
  { key: COMMAND_BUTTON_SIZE_LARGE, label: "Grand" },
];

export function isCommandButtonSize(size) {
  return Object.prototype.hasOwnProperty.call(METRICS_BY_SIZE, size);
}

const SMALL = METRICS_BY_SIZE[COMMAND_BUTTON_SIZE_SMALL];

function cssVar(name, fallbackPx) {
  return `var(--command-button-${name}, ${fallbackPx}px)`;
}

export const COMMAND_BUTTON_ICON_SIZE = cssVar("icon", SMALL.icon);
export const COMMAND_BUTTON_PADDING = cssVar("padding", SMALL.padding);
export const COMMAND_BUTTON_HOTKEY_SIZE = cssVar("hotkey", SMALL.hotkey);
export const COMMAND_BUTTON_HOTKEY_FONT_SIZE = cssVar(
  "hotkey-font",
  SMALL.hotkeyFont
);

// sx of the narrow arrow button of a split button (CommandGroupButton and the
// command buttons owning their own options arrow).
export const COMMAND_ARROW_BUTTON_SX = {
  p: 0,
  width: cssVar("arrow-width", SMALL.arrowWidth),
  height: cssVar("arrow-height", SMALL.arrowHeight),
  borderRadius: "4px",
  "& .MuiSvgIcon-root": { fontSize: cssVar("arrow-icon", SMALL.arrowIcon) },
};

// sx (CSS custom properties) to spread on the toolbar root.
export function getCommandButtonSizeVars(size) {
  const metrics = METRICS_BY_SIZE[size] ?? SMALL;
  return {
    "--command-button-icon": `${metrics.icon}px`,
    "--command-button-padding": `${metrics.padding}px`,
    "--command-button-arrow-width": `${metrics.arrowWidth}px`,
    "--command-button-arrow-height": `${metrics.arrowHeight}px`,
    "--command-button-arrow-icon": `${metrics.arrowIcon}px`,
    "--command-button-hotkey": `${metrics.hotkey}px`,
    "--command-button-hotkey-font": `${metrics.hotkeyFont}px`,
  };
}
