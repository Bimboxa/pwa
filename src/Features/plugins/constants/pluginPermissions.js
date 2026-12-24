// Permissions a plugin may be granted (createPluginBridge METHOD_PERMISSIONS
// / EVENT_PERMISSIONS), in the order they are listed to the user.
export const PLUGIN_PERMISSIONS = [
  { key: "scope:read", label: "Lire le contexte (projet, plan ouvert)" },
  { key: "baseMaps:read", label: "Lire les fonds de plan" },
  { key: "annotations:read", label: "Lire les annotations" },
  { key: "selection:read", label: "Suivre la sélection" },
  { key: "templates:write", label: "Créer ses listes et ses gabarits" },
  { key: "annotations:write", label: "Créer et modifier des annotations" },
  { key: "results:write", label: "Écrire des résultats sur les annotations" },
  { key: "valueMaps:write", label: "Créer des cartes de valeurs" },
  { key: "phasing:write", label: "Créer un phasage de ses annotations" },
  { key: "storage", label: "Enregistrer ses propres données" },
  { key: "ui", label: "Ouvrir ses écrans et afficher des messages" },
];

export const PLUGIN_PERMISSION_KEYS = PLUGIN_PERMISSIONS.map((p) => p.key);
