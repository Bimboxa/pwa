// Code registry of the business object TYPES. Each type is a family of
// business-object listings sharing the same behavior (left drawer panel,
// tools, default label / icon) and gets its own module in the left band:
// key "BUSINESS_OBJECTS" for STANDARD, "BUSINESS_OBJECTS_<TYPE>" otherwise
// (see utils/businessObjectModuleKeys.js). Per scope, db.scopeConfigs can
// override the module label (moduleLabelsByKey), icon (moduleIconKeysByKey),
// activation (disabledModuleKeys) and position (moduleOrder).
//
// Pure data: imported by the scopeConfig selectors and the init services
// (themselves imported by viewersSlice), so it must stay free of JSX / hooks.
// Adding a type = one entry here + one panel line in
// components/PanelBusinessObjectsByType.jsx.

export const DEFAULT_BUSINESS_OBJECT_TYPE_KEY = "STANDARD";

// Wording of the objects of a type (French UI strings, read by the tree,
// the create/edit dialog, the actions menu and the properties panel through
// utils/getBusinessObjectTypeOfListing) and feature flags.
// An org overrides the strings of a type key by key through
// appConfig.strings.businessObjectTypes.<TYPE_KEY> (e.g. lei names the
// STANDARD objects "Matériau"): the components read the resolved strings
// through hooks/useBusinessObjectType / useBusinessObjectTypeOfListing
// (utils/resolveBusinessObjectType), never this registry directly.
const STANDARD_STRINGS = {
  objectLabel: "Ouvrage",
  // plural, e.g. counts ("32 localisations")
  objectsLabel: "Ouvrages",
  newObject: "Nouvel ouvrage",
  // + ` "${parent.label}"`
  newChildPrefix: "Nouveau sous-ouvrage de",
  editObject: "Modifier l'ouvrage",
  addChild: "Ajouter un sous-ouvrage",
  empty: "Aucun ouvrage",
  noLinkedAnnotations: "Aucune annotation liée à cet ouvrage",
  linkTo: "Lier à un ouvrage",
  listLabel: "Liste d'ouvrages",
  // header of the module's listings panel (BandActiveBusinessObjectListing)
  listings: "Listes d'ouvrages",
  // creation button of the module's listing selector (empty state)
  createListing: "Créer une liste d'ouvrages",
  // whole-resource link button of the RESOURCES panel
  linkResourceTo: "Lier à l'ouvrage actif",
  // heading of the objects linked to a selected annotation
  linkedObjects: "Ouvrages liés",
};

// Quantities: a DPGF-like list of quantities (QUANTITY type).
const QUANTITY_STRINGS = {
  objectLabel: "Quantité",
  objectsLabel: "Quantités",
  newObject: "Nouvelle quantité",
  newChildPrefix: "Nouvelle sous-quantité de",
  editObject: "Modifier la quantité",
  addChild: "Ajouter une sous-quantité",
  empty: "Aucune quantité",
  noLinkedAnnotations: "Aucune annotation liée à cette quantité",
  linkTo: "Lier à une quantité",
  listLabel: "Liste de quantités",
  listings: "Listes de quantités",
  createListing: "Créer une liste de quantités",
  linkResourceTo: "Lier à la quantité active",
  linkedObjects: "Quantités liées",
};

// Nomenclatures: category trees — the objects are the categories.
const NOMENCLATURE_STRINGS = {
  objectLabel: "Catégorie",
  objectsLabel: "Catégories",
  newObject: "Nouvelle catégorie",
  newChildPrefix: "Nouvelle sous-catégorie de",
  editObject: "Modifier la catégorie",
  addChild: "Ajouter une sous-catégorie",
  empty: "Aucune catégorie",
  noLinkedAnnotations: "Aucune annotation liée à cette catégorie",
  linkTo: "Lier à une catégorie",
  listLabel: "Nomenclature",
  listings: "Nomenclatures",
  createListing: "Créer une nomenclature",
  linkResourceTo: "Lier à la catégorie active",
  linkedObjects: "Catégories liées",
};

// Locations ("Localisations"): the zones of a plan (levels, rooms, areas...).
const LOCATION_STRINGS = {
  objectLabel: "Localisation",
  objectsLabel: "Localisations",
  newObject: "Nouvelle localisation",
  newChildPrefix: "Nouvelle sous-localisation de",
  editObject: "Modifier la localisation",
  addChild: "Ajouter une sous-localisation",
  empty: "Aucune localisation",
  noLinkedAnnotations: "Aucune annotation liée à cette localisation",
  linkTo: "Lier à une localisation",
  listLabel: "Liste de localisations",
  listings: "Listes de localisations",
  createListing: "Créer une liste de localisations",
  linkResourceTo: "Lier à la localisation active",
  linkedObjects: "Localisations liées",
};

// hoursBudget: the objects are TASKS carrying an hours ratio (hoursRatio =
// hours per `unit`); hours budget = linked quantities × ratio, rolled up
// over the sub-tasks (utils/getBusinessObjectHoursBudget).
// color: the objects carry an editable color (row swatch, pickers in the
// form / properties panel). false = the color is neither shown nor editable;
// rows still store DEFAULT_BUSINESS_OBJECT_COLOR (never read).
// legendStyle: the objects carry a legend style (color + texture `fillType`,
// see Features/legend) and their listing can be picked as the legend of the
// editors (viewers.legendListingId): the linked annotations are drawn with
// the objects' styles instead of their own. Goes with `color: true`.
const STANDARD_FEATURES = {
  hoursBudget: false,
  color: true,
  legendStyle: true,
};

// Flags every type resolves to when its entry does not set them (the
// exported entries are normalized, consumers read plain booleans).
// quantities: "Quantités" tab, reference quantity + unit, row quantity.
// code: `code` field and the listing's "Codes / Renuméroter" card.
// titleRows: "Titre (bandeau)" rows.
// locate: the listing can opt in the "Localisation" (main annotations).
// status: the objects are open / closed points (row checkbox, Ouverts / Tous
// filter) — see utils/getBusinessObjectStatus.
// locateByDefault: a new listing opts in the "Localisation" unless told
// otherwise.
// multipleLocationsByDefault: a located listing accepts SEVERAL main
// annotations per base map unless listing.multipleLocationAnnotations says
// otherwise (see utils/allowsMultipleLocationAnnotations).
// singleObjectPerAnnotation: an annotation is linked to at most ONE object of
// a listing — linking it to another object of the same listing replaces the
// previous plain link (see utils/isSingleObjectPerAnnotationListing).
// assignByGeometry: "Affecter les annotations à l'intérieur" — the object's
// main POLYGON annotation links (and cuts) the annotations lying inside it
// (hooks/useAssignBusinessObjectToAnnotations); main annotations also take
// the object's color.
// autoNumbering: the rows always render in the flat 3-column "codes" layout,
// column 1 = the tree numbering (1, 1.1, 1.2…) computed at display time
// (getBusinessObjectsTreeDisplayMeta) — never written to `code`; goes with
// `code: false` (no code field, no "Renuméroter").
// flat: the listing is a flat ordered list — no sub-objects, no level
// navigation, reorder-only drag and drop (isBusinessObjectsTreeListing).
// phaseSelection: the objects are the PHASES of a phasing (Features/phasing):
// a row click selects the phase (displayed phases + phases of the next drawn
// annotations) instead of making the object the module's active object.
// annotationLinks: the rows offer the "link annotations" picking mode
// (relsBusinessObjectAnnotation). false for the phases, linked through
// db.relsPhaseAnnotation by the phases strip.
// defaultPropertiesTab: tab of the object properties panel opened when an
// object of the type is selected ("PROPS" = Infos | "QTY" = Quantités).
const FEATURE_DEFAULTS = {
  hoursBudget: false,
  color: false,
  legendStyle: false,
  workPackages: false,
  annotationListings: false,
  quantities: true,
  code: true,
  titleRows: true,
  locate: true,
  status: false,
  locateByDefault: false,
  multipleLocationsByDefault: false,
  singleObjectPerAnnotation: false,
  assignByGeometry: false,
  autoNumbering: false,
  flat: false,
  phaseSelection: false,
  annotationLinks: true,
  defaultPropertiesTab: "PROPS",
};

const BUSINESS_OBJECT_TYPES = [
  {
    key: "STANDARD",
    defaultLabel: "Ouvrages",
    // Key of viewers/data/moduleIconsMap.js.
    defaultIconKey: "foundation",
    // Ctrl+O — only the STANDARD type carries a module hotkey (the letter
    // namespace is global, see useViewerSwitchHotkeys).
    hotkey: "O",
    // 2D editor = the shared "MAP" instance (like Zones) so entering the
    // module keeps the camera framing; 3D editor = the shared 3D one.
    editors: ["MAP", "THREED"],
    strings: STANDARD_STRINGS,
    features: STANDARD_FEATURES,
  },
  {
    // Category trees (nomenclatures): same tree panel as STANDARD, no
    // module hotkey. Module key BUSINESS_OBJECTS_NOMENCLATURE — unknown to
    // the scopeConfigs rows written before it existed, so it follows the
    // org default (disabled unless listed in defaultEnabledModuleKeys) until
    // the scope enables it (see scopeConfigSelectors knownModuleKeys).
    key: "NOMENCLATURE",
    defaultLabel: "Nomenclatures",
    defaultIconKey: "category",
    editors: ["MAP", "THREED"],
    strings: NOMENCLATURE_STRINGS,
    features: STANDARD_FEATURES,
  },
  {
    key: "PINNED_OBJECTS",
    defaultLabel: "Objets localisés",
    defaultIconKey: "pushPin",
    editors: ["MAP", "THREED"],
    strings: STANDARD_STRINGS,
    features: { ...STANDARD_FEATURES, locateByDefault: true },
  },
  {
    key: "LOCATIONS",
    defaultLabel: "Localisations",
    defaultIconKey: "locationOn",
    editors: ["MAP", "THREED"],
    strings: LOCATION_STRINGS,
    features: {
      ...STANDARD_FEATURES,
      locateByDefault: true,
      multipleLocationsByDefault: true,
      singleObjectPerAnnotation: true,
      assignByGeometry: true,
    },
  },
  {
    // Quantities: a simplified STANDARD — same fields minus the stored code
    // (the rows are numbered from their tree position at display time),
    // objects not located, the "Quantités" tab opens first. The color +
    // texture are the legend style of the quantity.
    // Module key BUSINESS_OBJECTS_QUANTITY (knownModuleKeys rule, like
    // NOMENCLATURE), no module hotkey.
    key: "QUANTITY",
    defaultLabel: "Quantités",
    defaultIconKey: "qty",
    editors: ["MAP", "THREED"],
    strings: QUANTITY_STRINGS,
    features: {
      color: true,
      legendStyle: true,
      code: false,
      autoNumbering: true,
      defaultPropertiesTab: "QTY",
      locate: false,
      assignByGeometry: false,
      status: false,
    },
  },
  {
    // Planning: hierarchical TASKS carrying an hours ratio. Same tree panel,
    // with the ratio / rolled-up hours in the rows and a total band. Module
    // key BUSINESS_OBJECTS_PLANNING (knownModuleKeys rule, like
    // NOMENCLATURE), no module hotkey.
    key: "PLANNING",
    defaultLabel: "Planning",
    defaultIconKey: "task",
    editors: ["MAP", "THREED"],
    strings: {
      objectLabel: "Tâche",
  objectsLabel: "Tâches",
      newObject: "Nouvelle tâche",
      newChildPrefix: "Nouvelle sous-tâche de",
      editObject: "Modifier la tâche",
      addChild: "Ajouter une sous-tâche",
      empty: "Aucune tâche",
      noLinkedAnnotations: "Aucune annotation liée à cette tâche",
      linkTo: "Lier à une tâche",
      listLabel: "Liste de tâches",
      listings: "Listes de tâches",
      createListing: "Créer une liste de tâches",
      linkResourceTo: "Lier à la tâche active",
      linkedObjects: "Tâches liées",
    },
    // tasks have no color: name + ratio only
    // workPackages: the panel gets a second tab of work packages (sets of
    // linked annotations × the listing's tasks → hours) and the time
    // planning; tasks carry an optional globalLayerId (annotation partition).
    // annotationListings: the listing properties panel gets the "Liste
    // d'annotations" section — the drawing lists declared as feeding this
    // planning (listing.isForPlanning, declarative only).
    features: {
      hoursBudget: true,
      color: false,
      workPackages: true,
      annotationListings: true,
    },
  },
  {
    // Issues: points to follow up, open / closed. A title + a description,
    // plain links to annotations and resources — no code, no quantity, no
    // color, no location. Module key BUSINESS_OBJECTS_ISSUE (knownModuleKeys
    // rule, like NOMENCLATURE), no module hotkey. Named ISSUE, not NOTE: the
    // notes are the Krnet feed of Features/notesApp.
    key: "ISSUE",
    defaultLabel: "Points",
    defaultIconKey: "checklist",
    editors: ["MAP", "THREED"],
    strings: {
      objectLabel: "Point",
  objectsLabel: "Points",
      newObject: "Nouveau point",
      newChildPrefix: "Nouveau sous-point de",
      editObject: "Modifier le point",
      addChild: "Ajouter un sous-point",
      empty: "Aucun point",
      noLinkedAnnotations: "Aucune annotation liée à ce point",
      linkTo: "Lier à un point",
      listLabel: "Liste de points",
      listings: "Listes de points",
      createListing: "Créer une liste de points",
      linkResourceTo: "Lier au point actif",
      linkedObjects: "Points liés",
    },
    features: {
      status: true,
      quantities: false,
      code: false,
      titleRows: false,
      locate: false,
      color: false,
    },
  },
  {
    // Phasing: the objects are the ordered PHASES of the works (a name + the
    // fractional sortIndex, numbered from their position). The annotations
    // are linked to them by db.relsPhaseAnnotation (start / end / exclude),
    // from the phases strip of the editors — see Features/phasing. Module key
    // BUSINESS_OBJECTS_PHASING (knownModuleKeys rule, like NOMENCLATURE), no
    // module hotkey.
    key: "PHASING",
    defaultLabel: "Phasage",
    defaultIconKey: "linearScale",
    editors: ["MAP", "THREED"],
    strings: {
      objectLabel: "Phase",
      objectsLabel: "Phases",
      newObject: "Nouvelle phase",
      newChildPrefix: "Nouvelle sous-phase de",
      editObject: "Modifier la phase",
      addChild: "Ajouter une sous-phase",
      empty: "Aucune phase",
      noLinkedAnnotations: "Aucune annotation liée à cette phase",
      linkTo: "Lier à une phase",
      listLabel: "Phasage",
      listings: "Phasages",
      createListing: "Créer un phasage",
      // masculine: overrides the dialog's default "Nouvelle <listLabel>"
      newListing: "Nouveau phasage",
      linkResourceTo: "Lier à la phase active",
      linkedObjects: "Phases liées",
    },
    features: {
      color: false,
      code: false,
      autoNumbering: true,
      quantities: false,
      titleRows: false,
      locate: false,
      status: false,
      flat: true,
      phaseSelection: true,
      annotationLinks: false,
    },
  },
].map((type) => ({
  ...type,
  features: { ...FEATURE_DEFAULTS, ...type.features },
}));

export default BUSINESS_OBJECT_TYPES;

export function getBusinessObjectType(typeKey) {
  return BUSINESS_OBJECT_TYPES.find((t) => t.key === typeKey) ?? null;
}
