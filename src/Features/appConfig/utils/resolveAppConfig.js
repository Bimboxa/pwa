/*
 * add keys to the appConfig object.
 * - resolve remoteContainer paths
 */

import getRemoteContainerPathFromLocalStorage from "../services/getRemoteContainerPathFromLocalStorage";
import resolvePresetListingsAndScopesObjectFromAnnotationTemplatesLibraries from "../services/resolvePresetListingsAndScopesObjectFromAnnotationTemplatesLibraries";
import parseFrontmatter from "Features/documentation/utils/parseFrontmatter";
// Data image URL loaders (SVG + raster + PDF), shared with the lazy
// useDataImageUrl hook.
import {
  DATA_SVG_URL_LOADERS,
  DATA_IMAGE_URL_LOADERS,
  DATA_PDF_URL_LOADERS,
} from "./dataImageUrlLoaders";

// Dynamic asset loaders for background images or other features.
const APP_IMAGE_ASSET_LOADERS = import.meta.glob("../../../App/assets/*.png", {
  as: "url", // return the URL directly
  eager: false, // lazy load when needed
});

// Dynamic loaders for annotation template libraries
const LIBRARIES_LOADERS = import.meta.glob(
  "../../../Data/*/annotationTemplatesLibraries.js",
  {
    eager: false,
  }
);

// Dynamic loaders for articles nomenclatures libraries
const ARTICLES_NOMENCLATURES_LOADERS = import.meta.glob(
  "../../../Data/*/articlesNomenclaturesLibraries.js",
  {
    eager: false,
  }
);

// Dynamic loaders for business objects libraries (reusable lists of
// quantities / ouvrages / tasks…)
const BUSINESS_OBJECTS_LIBRARIES_LOADERS = import.meta.glob(
  "../../../Data/*/businessObjectsLibraries.js",
  {
    eager: false,
  }
);

// Dynamic loaders for mapping categories
const MAPPING_CATEGORIES_LOADERS = import.meta.glob(
  "../../../Data/*/mappingCategories.js",
  {
    eager: false,
  }
);

// Dynamic loaders for automated annotation procedures
const AUTOMATED_PROCEDURES_LOADERS = import.meta.glob(
  "../../../Data/*/automatedAnnotationsProcedures/index.js",
  {
    eager: false,
  }
);

// Dynamic loaders for image transformation prompts
const IMAGE_TRANSFORMATION_PROMPTS_LOADERS = import.meta.glob(
  "../../../Data/*/imageTransformationPrompts.js",
  {
    eager: false,
  }
);

// Dynamic loaders for the app event logging registry (appLog / Scribe)
const APP_LOG_EVENTS_LOADERS = import.meta.glob(
  "../../../Data/*/appLogEvents.js",
  {
    eager: false,
  }
);

// Dynamic loader for Data files (JS modules referenced via `importFromData`).
// Keep this narrow: a `Data/**/*` glob would also match .md/.css/.json files
// that Vite would then try to parse as JS at build time.
const DATA_LOADERS = import.meta.glob("../../../Data/**/*.js", {
  eager: false,
});

// Documentation: per-org Markdown pages, sidebar manifest, and optional CSS.
// Lives under Data/<orga>/documentation/.
const DOCUMENTATION_MD_LOADERS = import.meta.glob(
  "../../../Data/*/documentation/**/*.md",
  { query: "?raw", import: "default", eager: false }
);
const DOCUMENTATION_SIDEBAR_LOADERS = import.meta.glob(
  "../../../Data/*/documentation/sidebar.json",
  { eager: false }
);
const DOCUMENTATION_CSS_LOADERS = import.meta.glob(
  "../../../Data/*/documentation/**/*.css",
  { query: "?raw", import: "default", eager: false }
);
const DOCUMENTATION_IMAGE_LOADERS = import.meta.glob(
  "../../../Data/*/documentation/**/*.{png,jpg,jpeg,webp,svg,gif}",
  { query: "?url", import: "default", eager: false }
);

// Object library (Banque d'objets) — 3D object files (.glb) stored under each
// org's objectsLibrary folder, returned as URLs and resolved lazily.
const OBJECTS_LIBRARY_FILE3D_LOADERS = import.meta.glob(
  "../../../Data/*/objectsLibrary/**/*.glb",
  { query: "?url", import: "default", eager: false }
);

// Title blocks (cartouches) — declarative manifest modules stored under each
// org's titleBlocks folder, one folder per title block.
const TITLE_BLOCK_MANIFEST_LOADERS = import.meta.glob(
  "../../../Data/*/titleBlocks/*/titleBlock.js",
  { eager: false }
);

// Krto creation configurations — registry module stored under each org's
// configurations folder (one js file per configuration + assets/).
const KRTO_CONFIGURATIONS_LOADERS = import.meta.glob(
  "../../../Data/*/configurations/index.js",
  { eager: false }
);

// Krto configuration tutorials — one Markdown file per configuration, matched
// by convention on the configuration key: configurations/tutorials/<key>.md
// (shown by the right-band "Tutoriel" tool, Features/tutorial). Raw text, a
// few KB: resolved eagerly with the configuration; its images stay lazy.
const KRTO_TUTORIALS_MD_LOADERS = import.meta.glob(
  "../../../Data/*/configurations/tutorials/*.md",
  { query: "?raw", import: "default", eager: false }
);

// Command helpers — one Markdown file per command key of the commands
// toolbar registry under Data/<org>/commands/<COMMAND_KEY>.md: optional YAML
// frontmatter `gif: ./assets/x.gif` (path relative to the commands folder,
// resolved lazily through useDataImageUrl), body = the description shown by
// the « Commandes » dialog (Features/commandsToolbar, DialogCommandHelper)
// and searched by its search field. Raw text, a few KB each: resolved
// eagerly with the config; the gif stays lazy.
const COMMAND_HELPERS_MD_LOADERS = import.meta.glob(
  "../../../Data/*/commands/*.md",
  { query: "?raw", import: "default", eager: false }
);

export default async function resolveAppConfig(appConfig) {
  // edge case

  if (!appConfig) return;

  const newAppConfig = structuredClone(appConfig);

  // appConfig code
  const orgaCode = appConfig.orgaCode;
  // orgaData

  const newOrgaData = {};
  const orgaDataArray = Object.entries(appConfig.orgaData ?? {});
  for (let [key, orgaData] of orgaDataArray) {
    if (orgaData.importFromData) {
      const dataKey = `../../../Data/${orgaData.importFromData}`;
      const loader = DATA_LOADERS[dataKey];
      console.log("debug_3001_appConfig", dataKey, loader);
      if (loader) {
        const module = await loader();
        const data = module.default;
        newOrgaData[key] = data;
      }
    }
  }
  newAppConfig.orgaData = newOrgaData;
  console.log("debug_3001_appConfig", newAppConfig.orgaData);

  // annotation template libraries
  console.log(
    "debug_3012_appConfig",
    orgaCode &&
      appConfig.features.presetScopes?.fromAnnotationTemplatesLibraries
  );
  if (
    orgaCode &&
    appConfig.features.presetScopes?.fromAnnotationTemplatesLibraries
  ) {
    const libraryKey = `../../../Data/${orgaCode}/annotationTemplatesLibraries.js`;
    const loader = LIBRARIES_LOADERS[libraryKey];

    if (loader) {
      try {
        const module = await loader();
        const libraries = module.default;

        const presetScopeItems = appConfig.features.presetScopes.items;

        const {
          presetListingsObject,
          presetScopesObject,
          presetScopesSortedKeys,
        } =
          resolvePresetListingsAndScopesObjectFromAnnotationTemplatesLibraries(
            libraries,
            presetScopeItems
          );

        newAppConfig.presetListingsObject = {
          ...newAppConfig.presetListingsObject,
          ...(presetListingsObject ?? {}),
        };

        newAppConfig.presetScopesObject = {
          ...newAppConfig.presetScopesObject,
          ...(presetScopesObject ?? {}),
        };

        newAppConfig.presetScopesSortedKeys = [
          ...(newAppConfig.presetScopesSortedKeys ?? []),
          ...(presetScopesSortedKeys ?? []),
        ];
      } catch (error) {
        console.error(
          `[resolveAppConfig] Error loading libraries for "${orgaCode}":`,
          error
        );
      }
    } else {
      console.warn(
        `[resolveAppConfig] No libraries found for orgaCode "${orgaCode}" at ${libraryKey}`
      );
    }
  }

  // Krto creation configurations (card selector in the scope creator).
  // Registry: src/Data/<orgaCode>/configurations/index.js — default export is
  // an array of configuration objects (the Data files are gitignored, so the
  // schema is documented here):
  //   { key, name, description,
  //     kind,                       // optional creation flow of the card.
  //                                 // "PROMPT_IA": the recap replaces the
  //                                 // source / base maps sections by the
  //                                 // Prompt IA flow (description +
  //                                 // attachments → zip for an AI chat →
  //                                 // returned zip → base maps, listings,
  //                                 // templates, annotations, ouvrages) —
  //                                 // or the zip of an existing Krto,
  //                                 // loaded as is with its own
  //                                 // configuration (« Depuis un zip »);
  //                                 // recap-only, left out of the compact
  //                                 // dialog (getSimpleModeConfigurations).
  //                                 // absent => config-driven creation
  //     comments,                   // infos created with the Krto, whatever
  //                                 // the COMMENTS option: { listings: [{
  //                                 // key, name, comments: [seed] }] } —
  //                                 // ids replaced by keys, see
  //                                 // Features/comments/utils/commentSeedRefs.js
  //     isVoid,                     // true => "void" configuration (bare
  //                                 // scope built freely): simplified recap
  //                                 // (name + optional modules only) and
  //                                 // every pre-existing BASE_MAP listing of
  //                                 // the project hidden for the scope,
  //                                 // which gets its own listing (the ones
  //                                 // declared below, else "Fonds de plan")
  //                                 // — see scopeCreator/utils/
  //                                 // isVoidKrtoConfiguration.js
  //     code,                       // short monospace card label (e.g. "MET.TOIT")
  //     chipLabel,                  // card category chip (e.g. "Métré")
  //     optionalModules,            // creation options the user may toggle in
  //                                 // the recap ("DPGF" | "QUANTITY" |
  //                                 // "PHASING" | "CARNET_DETAIL" |
  //                                 // "PORTFOLIO" | "COMMENTS" — prechecked
  //                                 // when keywords.options lists its label,
  //                                 // e.g. "Quantités", "Infos");
  //                                 // absent/empty => Modules section hidden
  //     imagePath,                  // card SVG, relative to Data/<orgaCode>/
  //     recapImagePath,             // recap dialog illustration (svg/png/
  //                                 // jpg/webp), relative to Data/<orgaCode>/;
  //                                 // NOT resolved here: loaded lazily when
  //                                 // the recap opens (useDataImageUrl);
  //                                 // absent => hatched placeholder + code
  //     keywords: { ouvrage: [], type: [], options: [] },
  //     baseMaps: {
  //       disableExistingListings,  // hide the project's pre-existing
  //                                 // BASE_MAP listings for this scope;
  //                                 // the listings below are then always
  //                                 // CREATED, even when the project has
  //                                 // one with the same name
  //       listings: [{ name, verticalBaseMaps,
  //         fallback,               // true => created only when the project
  //                                 // has no BASE_MAP listing at all
  //         items: [
  //         { type: "BLANK_PAGE", name, pageFormat: "A4"|"A3",
  //           pageOrientation: "LANDSCAPE"|"PORTRAIT"|"SQUARE", scale },
  //         { type: "ASSET", name, assetPath, meterByPx },  // raster only
  //         { type: "PDF_PAGE", name, assetPath, pageNumber, scale,
  //           pageFormat, pageOrientation,  // optional: recap label +
  //                                         // printZone of the sheet
  //           dpi },                        // optional, default 150
  //                                 // assetPath relative to Data/<orgaCode>/;
  //                                 // the page is rasterized at scope
  //                                 // creation and kept as a PDF_PAGE
  //                                 // resource (regenerable base map) — or
  //                                 // points at the whole PDF when that PDF
  //                                 // is listed in `resources` below
  //       ]}],
  //                                 // every item may carry a 3D placement:
  //                                 // position: { x, y, z } (meters,
  //                                 // Three.js frame, Y up, centre of the
  //                                 // image), angleDeg, orientation
  //                                 // ("HORIZONTAL" default | "VERTICAL")
  //                                 // and `annotations`: seeds drawn on the
  //                                 // created base map with a template of
  //                                 // a library the configuration loads
  //                                 // ({ libraryKey, templateCategory |
  //                                 // templateLabel, type, props, … } —
  //                                 // full shape in scopeCreator/services/
  //                                 // seedConfigurationBaseMapAnnotationsService)
  //     },
  //     resources: [{ assetPath, name }],
  //                                 // PDFs (relative to Data/<orgaCode>/)
  //                                 // kept as PROJECT resources at scope
  //                                 // creation (kind PDF_SOURCE, dedup on
  //                                 // content); `name` = row name, default
  //                                 // the file name
  //     sourceConfigurationKeys,    // optional [configurationKey]: Krto
  //                                 // configurations whose scopes of the
  //                                 // project are suggested first in the
  //                                 // « Depuis un autre Krto » dialog
  //                                 // (DialogAddListingsFromScope)
  //     sourceScope: {              // optional « Krto source » settings of
  //       enabled,                  // the creation recap: `enabled` shows
  //       required,                 // the section even without
  //     },                          // sourceConfigurationKeys (every scope of
  //                                 // the project offered, installed or to
  //                                 // download); `required` (implies
  //                                 // enabled) gates the creation until an
  //                                 // installed source scope has at least
  //                                 // one listing ticked
  //     prerequisiteConfigurationKey, // optional configurationKey: the Krto
  //                                 // configuration the user must have
  //                                 // created first; shown as a warning
  //                                 // « Pré-requis : <name> » line on the
  //                                 // selector card
  //     annotations: {
  //       libraryKeys,              // annotationTemplatesLibraries keys
  //     },
  //     businessObjects: {
  //       libraryKeys,              // businessObjectsLibraries keys: one
  //                                 // listing per library at creation, when
  //                                 // the option of its type is checked
  //                                 // (QUANTITY => "QUANTITY" option…)
  //     },
  //     scopeConfig: {             // absent => org default modules/tools
  //       enabledModuleKeys,        // non-core modules to enable (keys of
  //                                 // useViewers.jsx; Fonds de plan + Dessin
  //                                 // always on; [] => core only)
  //       disabledCoreModuleKeys,   // optional core modules to disable
  //                                 // (["SCOPE"]; enabled when absent)
  //       disabledToolKeys,        // root-disabled tools (persisted form)
  //       disabledToolKeysByModule },
  //     landing: {                 // optional view defaults applied when the
  //                                 // Krto is created, then each time it is
  //                                 // opened from the dashboard (editable
  //                                 // scopes only — Features/viewers/hooks/
  //                                 // useLandingViewerModuleOnScopeOpen)
  //       editorKey,                // editor of the Dessin module to land on
  //                                 // ("THREED" = 3D; absent => 2D); the
  //                                 // scope then always lands on Dessin
  //       hideTemplatesPopper,      // « Gabarits » toggle off (no templates
  //                                 // popper)
  //       showScaleFigure,          // « Personnage » on
  //                                 // (features.scaleFigures)
  //       showGrid,                 // « Grille » on
  //       camera3d },               // initial 3D camera pose
  //                                 // { position: {x,y,z}, target: {x,y,z} }
  //                                 // in three world metres (Y up), applied
  //                                 // when landing on a 3D editor
  //     tutorial }                  // NOT declared in the file: derived here
  //                                 // from configurations/tutorials/<key>.md
  //                                 // when that file exists =>
  //                                 // { markdown, basePath }. Markdown
  //                                 // conventions (Features/tutorial):
  //                                 // "##" = section, ordered list = steps,
  //                                 // "![caption](./assets/x.svg)" in a step
  //                                 // = image icon (lazy, path relative to
  //                                 // the tutorials folder), ":::action{…}"
  //                                 // reserved for future action cards.
  // Named export `configurationKeywordFamilies` = [{ key, label }].
  // Yaml side: features.krtoConfigurations.simpleModeKeys (optional list of
  // configuration keys) restricts the compact creation dialog shown when the
  // "Gestion des configurations" device preference is off.
  if (orgaCode && appConfig.features?.krtoConfigurations?.enabled) {
    const registryKey = `../../../Data/${orgaCode}/configurations/index.js`;
    const loader = KRTO_CONFIGURATIONS_LOADERS[registryKey];
    if (loader) {
      try {
        const module = await loader();
        const configurations = module.default ?? [];
        const keywordFamilies = module.configurationKeywordFamilies ?? [];

        const items = [];
        for (const configuration of configurations) {
          if (!configuration?.key) continue;
          // clone: never mutate the module singleton, and keep the Redux
          // appConfig plain-serializable (no loaders inside items).
          const item = structuredClone(configuration);

          if (item.imagePath) {
            const fullPath = `../../../Data/${orgaCode}/${item.imagePath}`;
            const imageLoader =
              DATA_SVG_URL_LOADERS[fullPath] ||
              DATA_IMAGE_URL_LOADERS[fullPath];
            if (imageLoader) item.imageUrl = await imageLoader();
          }

          for (const listing of item.baseMaps?.listings ?? []) {
            for (const baseMapItem of listing.items ?? []) {
              if (!baseMapItem.assetPath) continue;
              const assetKey = `../../../Data/${orgaCode}/${baseMapItem.assetPath}`;
              const assetLoader =
                baseMapItem.type === "ASSET"
                  ? DATA_IMAGE_URL_LOADERS[assetKey]
                  : baseMapItem.type === "PDF_PAGE"
                    ? DATA_PDF_URL_LOADERS[assetKey]
                    : null;
              if (assetLoader) {
                baseMapItem.assetUrl = await assetLoader();
              } else {
                console.warn(
                  `[resolveAppConfig] Configuration "${item.key}": base map asset not found at ${assetKey}`
                );
              }
            }
          }

          for (const resource of item.resources ?? []) {
            if (!resource?.assetPath) continue;
            const assetKey = `../../../Data/${orgaCode}/${resource.assetPath}`;
            const assetLoader = DATA_PDF_URL_LOADERS[assetKey];
            if (assetLoader) {
              resource.assetUrl = await assetLoader();
            } else {
              console.warn(
                `[resolveAppConfig] Configuration "${item.key}": resource asset not found at ${assetKey} (PDF only)`
              );
            }
          }

          // tutorial (by convention, see KRTO_TUTORIALS_MD_LOADERS)
          const tutorialBasePath = "configurations/tutorials";
          const tutorialKey = `../../../Data/${orgaCode}/${tutorialBasePath}/${item.key}.md`;
          const tutorialLoader = KRTO_TUTORIALS_MD_LOADERS[tutorialKey];
          if (tutorialLoader) {
            try {
              const markdown = await tutorialLoader();
              if (typeof markdown === "string" && markdown.trim()) {
                item.tutorial = { markdown, basePath: tutorialBasePath };
              }
            } catch (error) {
              console.error(
                `[resolveAppConfig] Error loading tutorial for configuration "${item.key}":`,
                error
              );
            }
          }

          items.push(item);
        }

        newAppConfig.features.krtoConfigurations = {
          ...newAppConfig.features.krtoConfigurations,
          items,
          keywordFamilies,
        };

        // Backward-compat: a scope created from a configuration stores its key
        // in scope.presetScopeKey. Merge each configuration into
        // presetScopesObject (feeds getPresetScopeLabel and the listings sort
        // fallback) WITHOUT touching presetScopesSortedKeys, so the legacy
        // preset pickers keep ignoring these keys.
        const presetScopesObject = {
          ...(newAppConfig.presetScopesObject ?? {}),
        };
        for (const item of items) {
          presetScopesObject[item.key] = {
            key: item.key,
            name: item.name,
            listings: item.annotations?.libraryKeys ?? [],
          };
        }
        newAppConfig.presetScopesObject = presetScopesObject;
      } catch (error) {
        console.error(
          `[resolveAppConfig] Error loading configurations for "${orgaCode}":`,
          error
        );
      }
    }
  }

  // articles nomenclatures libraries
  if (
    orgaCode &&
    appConfig.features?.articlesNomenclatures
      ?.fromArticlesNomenclaturesLibraries
  ) {
    const libraryKey = `../../../Data/${orgaCode}/articlesNomenclaturesLibraries.js`;
    const loader = ARTICLES_NOMENCLATURES_LOADERS[libraryKey];

    if (loader) {
      try {
        const module = await loader();
        const libraries = module.default;
        newAppConfig.articlesNomenclaturesObject = Object.fromEntries(
          libraries.map((nom) => [nom.key, nom])
        );
      } catch (error) {
        console.error(
          `[resolveAppConfig] Error loading articlesNomenclaturesLibraries for "${orgaCode}":`,
          error
        );
      }
    } else {
      console.warn(
        `[resolveAppConfig] No articlesNomenclaturesLibraries found for orgaCode "${orgaCode}" at ${libraryKey}`
      );
    }
  }

  // mapping categories
  if (
    orgaCode &&
    appConfig.features?.articlesNomenclatures
      ?.fromArticlesNomenclaturesLibraries
  ) {
    const categoryKey = `../../../Data/${orgaCode}/mappingCategories.js`;
    const loader = MAPPING_CATEGORIES_LOADERS[categoryKey];

    if (loader) {
      try {
        const module = await loader();
        newAppConfig.mappingCategories = module.default;
      } catch (error) {
        console.error(
          `[resolveAppConfig] Error loading mappingCategories for "${orgaCode}":`,
          error
        );
      }
    } else {
      console.warn(
        `[resolveAppConfig] No mappingCategories found for orgaCode "${orgaCode}" at ${categoryKey}`
      );
    }
  }

  // Business objects libraries — reusable lists offered by « Depuis une
  // bibliothèque » when a business-object listing is created
  // (DialogCreateBusinessObjectListing). Registry:
  // src/Data/<orgaCode>/businessObjectsLibraries.js — default export is an
  // array of libraries (the Data files are gitignored, so the schema is
  // documented here):
  //   { key, name, description,
  //     typeKey,                  // business object type of the list
  //                               // (businessObjectTypesCatalog: "QUANTITY",
  //                               // "STANDARD"…); absent => STANDARD. A
  //                               // library is only offered in the module
  //                               // of its type
  //     rankStyles: [{ bold, bgTone, textTone }],
  //                               // « Style par rang » of the list, index 0
  //                               // = rank 1 (businessObjectRankStyles.js:
  //                               // bgTone WHITE | LIGHT | MEDIUM | DARK,
  //                               // textTone BLACK | GREY); absent =>
  //                               // default display
  //     items: [{                 // rows, in display order
  //       ref,                    // key of the row inside the library
  //       parentRef,              // ref of the parent row (tree); absent =>
  //                               // root
  //       label, isTitle, code, description, color,
  //       unit,                   // free text ("m²", "ml", "u"…): the
  //                               // default formula follows it
  //       tagLinks: [{ tagKey, formula }],
  //                               // « Configuration par tag »: tagKey =
  //                               // "NOMENCLATURE:CATEGORY" of
  //                               // mappingCategories.js; formula "" =>
  //                               // default formula of the unit. Turned
  //                               // into template links at creation for
  //                               // every template of the Krto carrying
  //                               // the tag, then on « Mettre à jour les
  //                               // liens »
  //       splitByGroup: true,     // « Décomposer par groupe »: the row's
  //                               // quantities broken down per annotation
  //                               // group (Features/annotationGroups).
  //                               // On a title row: the breakdown of the
  //                               // rows under it, one section per group
  //     }] }
  // No yaml flag: the registry file is the switch.
  if (orgaCode) {
    const librariesKey = `../../../Data/${orgaCode}/businessObjectsLibraries.js`;
    const loader = BUSINESS_OBJECTS_LIBRARIES_LOADERS[librariesKey];
    if (loader) {
      try {
        const module = await loader();
        newAppConfig.businessObjectsLibraries = structuredClone(
          (module.default ?? []).filter((library) => library?.key)
        );
      } catch (error) {
        console.error(
          `[resolveAppConfig] Error loading businessObjectsLibraries for "${orgaCode}":`,
          error
        );
      }
    }
  }

  // automated annotation procedures
  if (orgaCode) {
    const proceduresKey = `../../../Data/${orgaCode}/automatedAnnotationsProcedures/index.js`;
    const loader = AUTOMATED_PROCEDURES_LOADERS[proceduresKey];

    if (loader) {
      try {
        const module = await loader();
        // The registry also holds the SYSTEM_GENERATOR entries: the
        // generation procedures of the system listings
        // (`listing.system.procedureKey`, Features/systems). Never launched
        // by the user, they are kept apart from the launchable procedures:
        //   { key, type: "SYSTEM_GENERATOR", label, version,
        //     roles: [{ key, label }],          // template.systemRole values
        //     defaultParams, paramsDefinition: [{ key, label, unit, min }],
        //     generate: () => import(...) }     // pure generator, see
        //                                       // applySystemService
        // Library side: `system: { procedureKey, params? }` on the library
        // that defines the system, `systemRole` on its templates ("SOURCE" or
        // a role key), and `drawingShape: "SYSTEM"` + `systemListingKey` on
        // the template of another library that draws it.
        const allProcedures = module.default ?? [];
        newAppConfig.automatedAnnotationsProcedures = allProcedures.filter(
          (p) => p?.type !== "SYSTEM_GENERATOR"
        );
        newAppConfig.systemProcedures = allProcedures.filter(
          (p) => p?.type === "SYSTEM_GENERATOR"
        );
      } catch (error) {
        console.error(
          `[resolveAppConfig] Error loading automatedAnnotationsProcedures for "${orgaCode}":`,
          error
        );
      }
    }
  }

  // image transformation prompts
  if (orgaCode) {
    const promptsKey = `../../../Data/${orgaCode}/imageTransformationPrompts.js`;
    const loader = IMAGE_TRANSFORMATION_PROMPTS_LOADERS[promptsKey];

    if (loader) {
      try {
        const module = await loader();
        newAppConfig.imageTransformationPrompts = module.default;
      } catch (error) {
        console.error(
          `[resolveAppConfig] Error loading imageTransformationPrompts for "${orgaCode}":`,
          error
        );
      }
    }
  }

  // app log events registry (appLog / Scribe)
  if (orgaCode) {
    const key = `../../../Data/${orgaCode}/appLogEvents.js`;
    const loader = APP_LOG_EVENTS_LOADERS[key];

    if (loader) {
      try {
        const module = await loader();
        newAppConfig.appLogEvents = module.default;
      } catch (error) {
        console.error(
          `[resolveAppConfig] Error loading appLogEvents for "${orgaCode}":`,
          error
        );
      }
    }
  }

  // documentation - per-org Markdown docs (Docusaurus-style).
  // Opt-in: enabled only if a sidebar.json exists for this org.
  if (orgaCode) {
    const sidebarKey = `../../../Data/${orgaCode}/documentation/sidebar.json`;
    const sidebarLoader = DOCUMENTATION_SIDEBAR_LOADERS[sidebarKey];

    if (sidebarLoader) {
      try {
        const sidebarModule = await sidebarLoader();
        const sidebar = sidebarModule.default ?? sidebarModule;

        const docPrefix = `../../../Data/${orgaCode}/documentation/`;

        const pageLoaders = {};
        for (const [path, loader] of Object.entries(DOCUMENTATION_MD_LOADERS)) {
          if (!path.startsWith(docPrefix)) continue;
          // Per-page scheme: `pages/<slug>/index.md` -> page id `<slug>`.
          // Legacy flat/category files (e.g. `intro.md`) keep their path-based id.
          const id = path
            .slice(docPrefix.length)
            .replace(/\.md$/, "")
            .replace(/^pages\//, "")
            .replace(/\/index$/, "");
          pageLoaders[id] = loader;
        }

        const imageLoaders = {};
        for (const [path, loader] of Object.entries(
          DOCUMENTATION_IMAGE_LOADERS
        )) {
          if (!path.startsWith(docPrefix)) continue;
          // Per-page scheme: `pages/<slug>/images/x.gif` -> key `<slug>/images/x.gif`,
          // so it resolves against the page id `<slug>` (see resolveDocImageSrc).
          const relPath = path.slice(docPrefix.length).replace(/^pages\//, "");
          imageLoaders[relPath] = loader;
        }

        let customCss = null;
        const customCssKey = `${docPrefix}custom.css`;
        const cssLoader = DOCUMENTATION_CSS_LOADERS[customCssKey];
        if (cssLoader) {
          try {
            customCss = await cssLoader();
          } catch (error) {
            console.error(
              `[resolveAppConfig] Error loading documentation custom.css:`,
              error
            );
          }
        }

        newAppConfig.features = newAppConfig.features ?? {};
        newAppConfig.features.documentation = {
          enabled: true,
          basePath: `Data/${orgaCode}/documentation`,
          sidebar,
          pageLoaders,
          imageLoaders,
          customCss,
        };
      } catch (error) {
        console.error(
          `[resolveAppConfig] Error resolving documentation for "${orgaCode}":`,
          error
        );
      }
    }
  }

  // command helpers — per-org description / gif of the toolbar commands
  // (see COMMAND_HELPERS_MD_LOADERS). Always exposed (empty map when the org
  // has no commands folder) so the dialog needs no feature flag:
  //   features.commandHelpers = { basePath: "commands",
  //     byKey: { <COMMAND_KEY>: { description, gif } } }
  //   description: Markdown body (null when empty), gif: path relative to
  //   Data/<org>/commands/ (null when absent). An entry with neither is
  //   dropped.
  {
    const commandHelpersBasePath = "commands";
    const byKey = {};
    if (orgaCode) {
      const prefix = `../../../Data/${orgaCode}/${commandHelpersBasePath}/`;
      for (const [path, loader] of Object.entries(COMMAND_HELPERS_MD_LOADERS)) {
        if (!path.startsWith(prefix)) continue;
        const key = path.slice(prefix.length).replace(/\.md$/, "");
        try {
          const raw = await loader();
          const { data, content } = parseFrontmatter(raw);
          const description =
            typeof content === "string" && content.trim()
              ? content.trim()
              : null;
          const gif =
            typeof data?.gif === "string" && data.gif.trim()
              ? data.gif.trim()
              : null;
          if (!description && !gif) continue;
          byKey[key] = { description, gif };
        } catch (error) {
          console.error(
            `[resolveAppConfig] Error loading command helper "${key}":`,
            error
          );
        }
      }
    }
    newAppConfig.features = newAppConfig.features ?? {};
    newAppConfig.features.commandHelpers = {
      basePath: commandHelpersBasePath,
      byKey,
    };
  }

  // object library (Banque d'objets) — expose the 3D-file (.glb) loaders so the
  // lazily-loaded panel resolves an object's `file3d` to a bundled URL. The org
  // config declares the assets folder (features.objectsLibrary.assets3dPath).
  if (orgaCode && newAppConfig.features?.objectsLibrary) {
    const config = newAppConfig.features.objectsLibrary;
    const assets3dPath = config.assets3dPath ?? "assets";
    const dirPrefix = `../../../Data/${orgaCode}/objectsLibrary/${assets3dPath}/`;
    const file3dLoaders = {};
    for (const [path, loader] of Object.entries(
      OBJECTS_LIBRARY_FILE3D_LOADERS
    )) {
      if (!path.startsWith(dirPrefix)) continue;
      const fileName = path.slice(dirPrefix.length); // e.g. "pelleteuse.glb"
      file3dLoaders[fileName] = loader;
    }
    newAppConfig.features.objectsLibrary = {
      ...config,
      assets3dPath,
      file3dLoaders,
    };
  }

  // hardcoded fields for debug mode

  // if (options?.debug) {
  //   newAppConfig.remoteContainer = {
  //     ...newAppConfig.remoteContainer,
  //     path: "/0. DONNEES BIMBOXA",
  //   };
  // }

  // portfolios - resolve default logo asset (relative to Data/<orga>/)
  if (orgaCode && newAppConfig.features?.portfolios?.logoDefault?.path) {
    const config = newAppConfig.features.portfolios;
    const fullPath = `../../../Data/${orgaCode}/${config.logoDefault.path}`;
    const loader =
      DATA_IMAGE_URL_LOADERS[fullPath] || DATA_SVG_URL_LOADERS[fullPath];
    if (loader) {
      try {
        config.logoDefault.url = await loader();
      } catch (error) {
        console.error(
          `[resolveAppConfig] Error loading portfolio logo:`,
          error
        );
      }
    } else {
      console.warn(
        `[resolveAppConfig] portfolio logo not found at ${fullPath}`
      );
    }
  }

  // titleBlocks - resolve manifest modules (relative to Data/<orga>/)
  if (orgaCode && newAppConfig.features?.titleBlocks?.items?.length > 0) {
    const config = newAppConfig.features.titleBlocks;
    const manifestsByKey = {};
    for (const item of config.items) {
      if (!item?.key || !item?.path) continue;
      const fullPath = `../../../Data/${orgaCode}/${item.path}`;
      const loader = TITLE_BLOCK_MANIFEST_LOADERS[fullPath];
      if (!loader) {
        console.warn(
          `[resolveAppConfig] title block manifest not found at ${fullPath}`
        );
        continue;
      }
      try {
        const module = await loader();
        if (module?.default) manifestsByKey[item.key] = module.default;
      } catch (error) {
        console.error(
          `[resolveAppConfig] Error loading title block "${item.key}":`,
          error
        );
      }
    }
    config.manifestsByKey = manifestsByKey;
  }

  // bg images - dynamically load from assets based on urlFromAssetKey

  if (appConfig.features?.bgImages?.options?.length > 0) {
    const options = await Promise.all(
      appConfig.features.bgImages.options.map(async (bgImage) => {
        if (bgImage.urlFromAssetKey && !bgImage.url) {
          const assetKey = `../../../App/assets/${bgImage.urlFromAssetKey}.png`;
          const loader = APP_IMAGE_ASSET_LOADERS[assetKey];

          if (loader) {
            try {
              bgImage.url = await loader();
            } catch (error) {
              console.error(
                `[resolveAppConfig] Error loading asset "${bgImage.urlFromAssetKey}":`,
                error
              );
            }
          } else {
            console.warn(
              `[resolveAppConfig] Asset "${bgImage.urlFromAssetKey}.png" not found in App/assets/`
            );
          }
        }
        return bgImage;
      })
    );
    newAppConfig.features.bgImages.options = options;
  }

  // pov - resolve the logo stamped on the capture frame (relative to
  // Data/<orga>/). Output: features.pov.logoUrl. Optional: without it, the POV
  // logo falls back to the portfolio one (usePovLogoUrl).
  if (orgaCode && newAppConfig.features?.pov?.logoPath) {
    const relPath = newAppConfig.features.pov.logoPath;
    const fullPath = `../../../Data/${orgaCode}/${relPath}`;
    const loader =
      DATA_IMAGE_URL_LOADERS[fullPath] || DATA_SVG_URL_LOADERS[fullPath];
    if (loader) {
      try {
        newAppConfig.features.pov.logoUrl = await loader();
      } catch (error) {
        console.error(`[resolveAppConfig] Error loading pov logo:`, error);
      }
    } else {
      console.warn(`[resolveAppConfig] pov logo not found at ${fullPath}`);
    }
  }

  // watermark - resolve per-org SVG paths to URLs (one per aspect ratio).
  // Source: features.watermark.pathsByAspectRatio (relative to Data/<orga>/).
  // Output:  features.watermark.urlsByAspectRatio (same keys, full URLs).
  if (orgaCode && newAppConfig.features?.watermark?.pathsByAspectRatio) {
    const pathsByAspect = newAppConfig.features.watermark.pathsByAspectRatio;
    const urlsByAspect = {};
    for (const [aspectKey, relPath] of Object.entries(pathsByAspect)) {
      const fullPath = `../../../Data/${orgaCode}/${relPath}`;
      const loader = DATA_SVG_URL_LOADERS[fullPath];
      if (!loader) {
        console.warn(
          `[resolveAppConfig] watermark SVG not found at ${fullPath}`
        );
        continue;
      }
      try {
        urlsByAspect[aspectKey] = await loader();
      } catch (error) {
        console.error(
          `[resolveAppConfig] Error loading watermark "${aspectKey}":`,
          error
        );
      }
    }
    newAppConfig.features.watermark.urlsByAspectRatio = urlsByAspect;
  }

  // watermark logo - SVG or raster image used as a corporate stamp on
  // captures. Source: features.watermark.logoPath (relative to
  // Data/<orga>/). Output: features.watermark.logoUrl (full URL).
  if (orgaCode && newAppConfig.features?.watermark?.logoPath) {
    const relPath = newAppConfig.features.watermark.logoPath;
    const fullPath = `../../../Data/${orgaCode}/${relPath}`;
    const loader =
      DATA_SVG_URL_LOADERS[fullPath] || DATA_IMAGE_URL_LOADERS[fullPath];
    if (loader) {
      try {
        newAppConfig.features.watermark.logoUrl = await loader();
      } catch (error) {
        console.error(
          `[resolveAppConfig] Error loading watermark logo:`,
          error
        );
      }
    } else {
      console.warn(
        `[resolveAppConfig] watermark logo not found at ${fullPath}`
      );
    }
  }

  // walk mode - weapon images shown bottom-center of the 3D view: the
  // RPG-style lance (no image = no weapon overlay) and the laser meter of
  // the measure tool. Sources: features.walkMode.{rpgImagePath,
  // measureImagePath} (relative to Data/<orga>/). Outputs:
  // features.walkMode.{rpgImageUrl, measureImageUrl} (full URLs).
  const walkImages = [
    ["rpgImagePath", "rpgImageUrl"],
    ["measureImagePath", "measureImageUrl"],
  ];
  for (const [pathKey, urlKey] of walkImages) {
    const relPath = newAppConfig.features?.walkMode?.[pathKey];
    if (!orgaCode || !relPath) continue;
    const fullPath = `../../../Data/${orgaCode}/${relPath}`;
    const loader =
      DATA_IMAGE_URL_LOADERS[fullPath] || DATA_SVG_URL_LOADERS[fullPath];
    if (loader) {
      try {
        newAppConfig.features.walkMode[urlKey] = await loader();
      } catch (error) {
        console.error(
          `[resolveAppConfig] Error loading walkMode ${pathKey}:`,
          error
        );
      }
    } else {
      console.warn(
        `[resolveAppConfig] walkMode ${pathKey} not found at ${fullPath}`
      );
    }
  }

  // scale figures - cut-out characters of the 3D editor (« Personnage »
  // command). Source: features.scaleFigures.items[].imagePath (relative to
  // Data/<orga>/). Output: the same items with `imageUrl`; an item whose
  // image is missing is dropped (no item = no command).
  if (Array.isArray(newAppConfig.features?.scaleFigures?.items)) {
    const resolvedFigures = [];
    for (const item of newAppConfig.features.scaleFigures.items) {
      if (!orgaCode || !item?.key || !item?.imagePath) continue;
      const fullPath = `../../../Data/${orgaCode}/${item.imagePath}`;
      const loader =
        DATA_IMAGE_URL_LOADERS[fullPath] || DATA_SVG_URL_LOADERS[fullPath];
      if (!loader) {
        console.warn(
          `[resolveAppConfig] scale figure ${item.key} not found at ${fullPath}`
        );
        continue;
      }
      try {
        resolvedFigures.push({ ...item, imageUrl: await loader() });
      } catch (error) {
        console.error(
          `[resolveAppConfig] Error loading scale figure ${item.key}:`,
          error
        );
      }
    }
    newAppConfig.features.scaleFigures = {
      ...newAppConfig.features.scaleFigures,
      items: resolvedFigures,
    };
  }

  // path
  const remoteContainerPath = getRemoteContainerPathFromLocalStorage();
  if (remoteContainerPath?.length > 0) {
    newAppConfig.remoteContainer = {
      ...newAppConfig.remoteContainer,
      path: remoteContainerPath,
    };
  }
  // projectsPath

  if (appConfig.remoteContainer?.projectsPathRelative) {
    newAppConfig.remoteContainer = {
      ...newAppConfig.remoteContainer,
      projectsPath:
        newAppConfig.remoteContainer.path +
        newAppConfig.remoteContainer.projectsPathRelative,
    };
  }

  // orgaDataPath
  if (appConfig.orgaData?.pathRelative) {
    newAppConfig.orgaData = {
      ...newAppConfig.orgaData,
      path:
        newAppConfig.remoteContainer.path + newAppConfig.orgaData.pathRelative,
    };
  }

  // return

  return newAppConfig;
}
