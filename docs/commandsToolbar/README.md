# Commands toolbar (`src/Features/commandsToolbar`)

The single toolbar gathering every annotation command of the 2D map editor
and the 3D editor: one button + tooltip per command, one folder per command.
A command irrelevant in the current context (selection, 2D vs 3D editor) is
**hidden from the toolbar** by default (`commandsToolbar.hideDisabledCommands`,
the « Masquer les commandes désactivées » checkbox of the « Commandes » dialog,
persisted per device; an armed command stays visible, orphan dividers and
empty groups are dropped); with the option off it stays **disabled** with a
reason and the order is stable. Buttons and group / right-click menus never
hide a command themselves — only `CommandsToolbar` filters.
With that option on, the toolbar is also **selection-aware**: while at least
one annotation is selected it only keeps the commands tagged
`usesSelection: true` (see « Selection filter » below). Option off = every
command is shown, whatever the selection.
It replaced three launch points (the « Commandes » side of
`PopperMapListings` / `PopperDrawingTools` / the docked Dessin panel, the
tool buttons of `ToolbarEditAnnotation(s)`, and the quick-action row above the
selected annotation in 2D / 3D).

## Layout

`SectionViewer` renders `CommandsToolbar` once, around the editors area:

- docked `TOP` / `BOTTOM` / `LEFT` (`commandsToolbar.dock`): in-flow strip, the
  editors shrink (LEFT is a column wrapping into columns);
- `FLOATING`: absolute layer inside the editors area, dragged by its grip,
  wrapping on several lines (max 640 px). Released within 24 px of the top /
  bottom / left edge it docks there (`useToolbarDockDrag`).

Dock, floating position and the last-used command of every group persist in
localStorage (`services/commandsToolbarLocalStorage.js`, hydrated in the
slice). Default dock: LEFT (vertical strip). A floating toolbar paints over
the edit poppers (`PanelShowable` is a stacking context).

Button size: three sizes — `SMALL` (default, the historical look), `MEDIUM`,
`LARGE` — picked in the « Commandes » dialog (« Taille des boutons »: Petit /
Moyen / Grand) and persisted with the rest (`commandsToolbar.buttonSize`).
The metrics live in `constants/commandButtonSizes.js`: the toolbar root
publishes them as CSS custom properties (`getCommandButtonSizeVars`) and the
buttons read them with a SMALL fallback (`COMMAND_BUTTON_ICON_SIZE`,
`COMMAND_BUTTON_PADDING`, `COMMAND_ARROW_BUTTON_SX` for the arrow of a split
button…). A button rendered outside the toolbar row (group menus, right-click
menu, phone sheet) therefore stays small. A command `Button` that adds its own
arrow next to `CommandButton` must spread `COMMAND_ARROW_BUTTON_SX` instead of
hard-coding a size.

Visibility (`hooks/useShowCommandsToolbar.js`): the editing modules MAP /
ZONES / business objects / BASE_MAPS / MESHES displaying a 2D map editor or
the 3D editor; never in the read-only Viewer module; hidden under capture
framing, walk mode, PDF editor, base maps grid, create base map section.
Buttons and hotkeys share this visibility. The layout is per module
(`constants/toolbarLayout.js`, `getToolbarLayout(moduleKey)`): the BaseMaps
module shows the « Repère » group, its two base map placement commands and
« Dessiner un trait de coupe » (`DRAW_SECTION_LINE`, 2D and 3D editors,
horizontal plans — `Features/baseMapLinks`) with « + fond de plan »
(`CREATE_SECTION_BASE_MAP`) alone; the Maillage module (MESHES) shows « Repère » and the « Ligne de
coupe » command (`DRAW_CUT_LINE`, `Features/threedCutLines`), followed by
« Déplacer » / « Tourner » (`MOVE_ANNOTATION` / `ROTATE_ANNOTATION`, which
carry a cut line there — `getThreedToolState` has a MESHES branch that skips
the drawing tools gate) alone.
`DEFAULT_LAYOUT` is ordered by tool family, from the scene context to
the quality tools: « Repère » → base map placement → draw (the templateless
types, then the revolution axis) → lines in a surface → cuts (opening,
segment, surface / face) → topological cuts (subtraction, hollow out) → faces
(extrude, isolate, merge) → create / modify from the selection (clone, merge,
join, walls…) → move / rotate / view toggles of one annotation → quality
(duplicates, cleanup, simplify, arcs). This order is display only: the
registry order of `commands/index.js` drives the hotkey resolution.

The layout is written as **named sections** (`{ key, label, entries }`,
`TOOLBAR_SECTIONS` / `getToolbarSections(moduleKey)`): the toolbar renders
the flat form (`TOOLBAR_LAYOUTS`, a divider between two sections), the
« Commandes » dialog lists the commands under the section labels (« Repère »,
« Fond de plan », « Dessin », « Ligne / bande / Murs » (right after the draw
commands so « ligne ↔ bande » keeps a stable position whatever the selected
type), « Lignes dans une surface », « Coupes »,
« Soustraction / Évidement », « Faces / Extrusion », « Créer / modifier depuis la
sélection », « Déplacer / Affichage », « Qualité ») of the layout of the module
selected with its chips (`getToolbarSections(moduleKey)`: « Coupes /
élévations » in Fonds de plan, « Mailles » / « Lignes de coupe » in
Maillage), so the commands of every module can be searched and ticked for
the right-click menu. The last button of the
toolbar (`ButtonOpenCommandsDialog`, not a command) opens that dialog.

« Nouvel objet » (`CREATE_BUSINESS_OBJECT`, hotkey N, same section) takes the
place of « Nouveau gabarit » in the business-objects modules: each of the two
commands returns `NOT_OFFERED_STATE` in the other's modules
(`isBusinessObjectsModuleKey(ctx.viewerKey)`), so only one claims N. Its
label follows the module's type through `getLabel(ctx)` (« Nouvelle
quantité » in Quantités, « Nouvel ouvrage »…; the « Commandes » dialog keeps
the static « Nouvel objet »). Its `run` opens, through the slice
(`createBusinessObjectDialogOpen`), `DialogCreateBusinessObjectFromCommand` →
`businessObjects/components/DialogCreateBusinessObject`: an « À ajouter
dans » band (listings of the module's type, or a new listing created with
the object), the object form (`FormBusinessObjectFields`, shared with
`DialogBusinessObjectForm`; the new object goes under the level the tree is
opened on) and a « Création rapide » tab. That tab is a multi-line text with
the grammar of the panel's quick edit (TAB = level, `(unit)`, `[unit]` =
title) plus a leading `[n]` — the hierarchical number of an existing object
when the text was generated (`[1.2]`). Objects are matched by that reference
only, a line without it is created, and nothing is ever deleted: an object
whose line is removed stays as it is
(`businessObjects/utils/businessObjectsQuickText.js`).

« Nouveau gabarit » (`CREATE_ANNOTATION_TEMPLATE`, hotkey N — yields to the
meshing mode, which owns N — section « Gabarits », head of the default
layout) sits right next to the templates popper toggle — no divider between
the two (`CommandsToolbar`). Its pure `run` opens, through the slice
(`createAnnotationTemplateDialogOpen`), the dialog the toolbar mounts once
(`DialogCreateAnnotationTemplateFromCommand`):
`DialogCreateAnnotationTemplate` with `withListingPicker`: a greyed « À grouper dans »
band on top shows the listing the template is added to — the selected
listing, with a selector over the scope's own annotation listings
(`useAnnotationTemplateTargetListings`: no system listing, none linked from
another scope), or, while none is selected, the editable name (« Repérage »
by default) of a listing created with the template. The target listing
becomes the selected one, and the annotations panel is shown again when it
was hidden (`setPopperHidden(false)`), so the new template is seen. The
dialog has two tabs, « Gabarit » and « Saisie rapide »: run from the N hotkey
(`run`'s 4th argument `{ fromHotkey: true }`, passed by `useCommandsHotkeys`
and stored as `createAnnotationTemplateDialogSource: "HOTKEY"`) it opens on
« Saisie rapide » (`initialKind`), from a button on « Gabarit ». On
« Gabarit », a new group picked while the label is empty turns the button
into « Créer le groupe », which adds the empty group to the listing. Not a
`DRAWING_COMMAND`: templates can be prepared before the scope has a base map.

« Afficher les réseaux de points d'ancrage » (`TOGGLE_ANCHOR_NETWORKS`),
« Dessiner un réseau de points d'ancrage » (`DRAW_ANCHOR_NETWORK`, rides the
click-by-click polyline draw) and « Annotations du réseau »
(`MANAGE_ANCHOR_NETWORKS`, display option + lists) form the « Réseaux de
points d'ancrage » section of the default layout (2D editor,
`Features/anchorNetworks`): chains of anchor points whose moves carry the
points of the side without locked point and the annotation vertices lying
on the points that move.
See [`docs/anchorNetworks/README.md`](../anchorNetworks/README.md).

« Dessiner un plan de niveau » (`DRAW_LEVEL_PLANE`, Dessin module, 2D and 3D
editors), « Gestionnaire des plans de niveau » (`MANAGE_LEVEL_PLANES`) and
« Afficher les plans de niveau » (`TOGGLE_LEVEL_PLANES`, the eye sentinel of
`scopeVisibility` — global: while off no plane is drawn, whatever the session
eye of each plane) form the « Plans de niveau » section, right before the
draw commands (`Features/levelPlanes`). A level plane is a templateless POLYGON flagged
`isLevelPlane` (scope-level, own eye sentinel `LEVEL_PLANES_TEMPLATE_ID`, out
of the « Sans gabarit » rows, no quantities, never auto-merged): a height
reference carrying `levelPlaneKind` (`SURFACE` / `UNDERSIDE` — « sous-face »),
its height (`offsetZ`, meters) and its slope. Both kinds use the secondary
color, hatched each its own way: a surface `fillType` HATCHING_LEFT, a
sous-face HATCHING
— the kind and its fill are always written together (`getLevelPlaneStyle`).
The draw command arms the regular surface tools with its own session key
(`DRAW:LEVEL_PLANE`, twin of the pencil); the drawing toolbar shows the
surface / sous-face toggle (remembered), and the commit names the plane
« PN-01 », « PN-02 »… per scope. In 2D the height is the offset typed in the
drawing toolbar and the slope a guide line (« Ajouter une pente »); in 3D both
come from the drawn face (`commitDrawnFace`: parallel to a base map, or tilted
— per-vertex `offsetBottom`); a vertical face is refused. A selected plane
gets its own edit toolbar (`ToolbarEditLevelPlane`) and properties
(`SectionLevelPlaneProperties`): name, kind, height, « Caler les murs ». The
manager menu (`PopoverManageLevelPlanes`, opened through
`commandsToolbar.levelPlanesMenuOpen` under the command button —
`ButtonManageLevelPlanes` registers it as anchor, two lines per plane) lists
the planes of the displayed base map and offers « Caler tous les murs ». The
fit (`computeWallsLevelFit`, one undo step, no lasting link) writes the
per-vertex `offsetBottom` / `offsetTop` of the VISIBLE walls — every POLYLINE
and STRIP (a plane split by inner lines is sampled facet by facet,
`getLevelPlaneZAtPoint`; the fit adds a vertex to the wall wherever the planes
change along it — outline or inner line crossed, or one of their points lying
on the wall: `computeWallSlopeBreaks`, the point of the plane is shared when
it lies there — and CUTS the wall where the height steps from a plane to the
next one, or where it leaves its plane: each piece at its height, the new
pieces created through `useCreateAnnotation`; the offsets follow the 3D
convention of the wall: the head of a thick wall — strip, cm line — rides on
its foot, `topFollowsFoot`, the head of a thin one is fixed),
whatever its thickness unit, openings left out — whose vertices lie in a
plane of their base map: a SURFACE sets the foot (the head follows when no
UNDERSIDE covers the vertex — the wall keeps its height), an UNDERSIDE sets
the head. Planes are sampled at each vertex (`getAnnotationHeightAtPoint`:
guide line ramp or per-vertex plane), so a wall follows a slope exactly
between two vertices of one plane; walls running over a change of slope or
half outside a plane are counted in the toast (they need a vertex there).

« Dessiner un trait de coupe » (`DRAW_SECTION_LINE`) arms the two-click draw
of a section mark (`BASE_MAP_LINK`): a template-less helper of the scope,
labelled « A-A », « B-B »…, drawn in the Fonds de plan and Dessin modules
(section « Coupes / élévations » of both layouts — 2D editor, or
3D editor: two clicks on a horizontal plan, `commitDrawnBaseMapLinkService`)
and shown / selectable in the Fonds de plan and Dessin modules, 2D and 3D
(`buildBaseMapLinkObject3D`), while « Afficher les traits de coupe »
(`TOGGLE_SECTION_LINES`, next to it in the section — a session toggle,
`popperMapListings.showSectionMarks`, on by default and turned back on when
a section line tool is armed) is on. The red traces of the vertical base maps
are a separate matter: they are only drawn while « Vue de l'élévation »
(`TOGGLE_ELEVATION_VIEW`, `baseMapTraces.elevationViewPinned`) is on; the
outlines of the offset zones follow « Afficher les zones décalées »
(`TOGGLE_OFFSET_ZONES`, `popperMapListings.showOffsetZones`, same rules). The base maps list has no eye row for any of
these any more. It is **not** gated by `getDrawToolsGate` (that module forces the
SELECT interaction mode for its listings popper). The mark is then located
on a vertical base map from the « Traits de coupe » section of the listings
popper — the drawing helper is titled « Repérage du trait de coupe » and
carries the « Adapter l'échelle » switch (off: the base map keeps its scale,
1st click = anchor, 2nd click = direction) — which poses that base map in 3D
(`resyncBaseMapLinkPlacementsService`).

« Localiser un trait de coupe » (`LOCATE_SECTION_LINE`, same section, 2D
editor, VERTICAL base map only) arms that same locate draw from the toolbar,
in the Fonds de plan and Dessin modules: 1st click = anchor of the mark, 2nd
click = its direction, the base map keeping its scale. Its button
(`ButtonLocateSectionLine`) arms the mark at once when the scope has a single
one, and opens a menu of the scope's marks (`useBaseMapLinksOfScope`: label,
plan, where it is already located) otherwise; a second click disarms.

« + fond de plan » (`CREATE_SECTION_BASE_MAP`, Fonds de plan and Dessin
modules, also a button of the mark's edit toolbar) works on the selected
source mark: it switches the module to its 3D editor when needed and arms
the placement mode (`sectionBaseMapPlacement` slice). The drawing helper
(`SectionSectionBaseMapPlacementHelper`) picks a new blank page (name,
format, size, scale, folder) or an existing vertical base map of the scope;
the page is previewed inside a fluo green frame in the vertical plane of the
mark and slid in that plane by drag and drop (`useSectionBaseMapPlacement`).
Space / Enter create the page, locate the mark on it (keep-scale clone built
by `computeSectionBaseMapPlacement`, so the resync writes the previewed pose)
and select the new base map; Escape cancels.

« Ajouter un fond de plan (page blanche) » (`CREATE_BLANK_BASE_MAP`, 3D
editor, third entry of the « Fond de plan » section next to « Déplacer » /
« Tourner le fond de plan », same availability) needs no selection: it arms
the `blankBaseMapPlacement` slice (`Features/threedBaseMapCreate`).
Hotkey « F » (3D editor only — « F » is « Couper une surface » in 2D; it
yields to the meshing mode, whose « F » toggles the adjacent faces merge).
`BlankBaseMapPlacementOverlayThreed` resolves the point under the cursor with
the first-point snap cascade of the 3D drawing (`computeSnapTarget`: vertex,
edge, scan, ground grid node, base map plane / annotation face) and previews
the blank page **centred on that point**, glued on the plane detected there,
inside the blinking fluo green frame of `createSectionBaseMapPreview`.

- A base map is stored flat or upright, turned around the vertical axis: on a
  tilted face the page goes through the snapped point and takes the nearest
  of the two orientations (`computeBlankBaseMapPose`, 45° threshold). Flat on
  a base map it is turned like it, else like the user frame; upright it faces
  the camera.
- Keys, mirrored by the drawing helper (`SectionBlankBaseMapPlacementHelper`,
  title « Nouveau fond de plan »): `T` size (A4 / A3), `F` format (paysage /
  carré / portrait), `E` scale (1:10 … 1:100), `N` normal axis (Auto → Z → X
  → Y of the user frame, Auto = the detected plane). While the mode is armed
  these letters are withheld from the command hotkeys
  (`canFireCommandHotkey`), the right panel tool hotkeys and the « T » 2D / 3D
  toggle.
- A click (no drag), Space or Enter create the page (`« Page blanche N »`, in
  the selected base maps folder, else the folder of the main base map) with
  its pose, and select it as the main base map. The previous main keeps its
  image and annotations displayed (its eye states are carried over to
  `visibleBaseMapIdsIn3d` / `annotationsModeByBaseMapIdIn3d`), the other base
  maps are untouched. Escape, the X of the helper or a second click on the
  button cancel.

« Comparer les fonds de plan » (`COMPARE_BASE_MAPS_VERTICAL` /
`COMPARE_BASE_MAPS_HORIZONTAL`, 2D editor of the Dessin module, section
« Comparer les fonds de plan » — `Features/baseMapsCompare`, both built by
`utils/createCompareBaseMapsCommand`): toggles a slider line across the
editor — vertical (dragged left / right) or horizontal (dragged up / down),
the two exclude each other (`viewers.baseMapsCompareAxis`, session state).
The main base map (image, imported vectors, orthophoto) is clipped to the
left / top side, the base maps overlaid on it (`Features/baseMapOverlays`,
shown in their own colors while comparing) to the other side; the annotations
of the main base map stay on both sides. Enabled only while at least one
other base map is displayed over the main one (count published by
`MainMapEditorV3` through `displayedBaseMapOverlaysStore`). Same imperative
pattern as the version slider of the Fonds de plan module
(`CompareVersionSlider`): `CompareBaseMapsSlider` rewrites the two clip
polygons of `StaticMapContent` on drag and on camera change, taking the
screen halves back to the base map user space through the screen matrix of
the clipped group. Not a `DRAWING_COMMAND`.

« Grille » (`TOGGLE_GRID`, 2D editor, section « Grille ») is always the
**first** command of the default and Fonds de plan layouts: it toggles the
editor grid (metric grid over the current base map, snap target while drawing
/ moving), its small arrow opening the cell size and « Grille dynamique »
options — see `docs/editorGrid/README.md`.

The « Repère » section (3D only) drives the user frame of the 3D editor
(`threedEditor.axesSettings`, a device preference). « Afficher le repère »
(`TOGGLE_AXES`) toggles the in-scene axes: it stands alone before the group,
always visible (`keepOnSelection`). The group holds `PLACE_AXES` /
`RESET_AXES`, and `GEOLOCATE_AXES` follows on its own button: « Orienter le
repère » is a 2-click tool
(`Features/threedAxesPlacement`: origin, then X axis direction, the in-scene
axes rotating live), « Géolocaliser le repère » opens a dialog
(`Features/geolocation`: GPS position of the frame origin + compass bearing of
its X axis, typed in or deduced from a geolocated base map; stored on the
project as the geolocation of the world frame, `project.geolocation = { lat,
lng, northYawDeg }`, so the values of the user frame follow it when it moves;
a satellite capture is placed from it, and the first one sets it) and
« Réinitialiser le repère » puts the frame back to the world origin with no
rotation. The frame origin is a snappable point of every 3D tool while the
axes are shown.

« Repère local » (`BLOCK_LOCAL_FRAME`, 3D editor, last entry of the « Repère »
section) is only offered while the main base map is a blocks base map
(`NOT_OFFERED_STATE` otherwise). Its button opens a menu on the local frame
of the blocks drawn there (`block.origin`, `blocks/utils/blockLocalFrame.js`):
show / hide the in-scene helpers (`threedEditor.blockLocalFrame.visible`),
move the frame of a block — the 2-click tool of « Orienter le repère », armed
with `setAxesPlacementModeActive({ blockId })`, so `PLACE_AXES` is only
`active` when no block is targeted — or reset it on the bounding box of the
block. Spec: `specs/blocks/annotation-blocks/spec.md` § 6.10.

The « Nettoyage » group (`CLEAN` / `REPAIR`, « Nettoyer » as default slot):
« Nettoyer » purges the deleted annotations of the current scope (soft-deleted
tombstones, orphan points, dead mesh paints — `purgeDeletedAnnotationsService`,
the same service as « Purger les suppressions » in the 2D editor settings)
after a confirmation dialog that announces the counts (dry run); « Réparer la
géométrie » repairs the selected line / surface / strip.

« Ajouter les points d'intersection » (`ADD_INTERSECTION_POINTS`, section
« Créer / modifier depuis la sélection »): with exactly two lines / surfaces
selected, inserts a vertex in BOTH annotations at every crossing of their main
rings (`findPolylineIntersections`: arcs sampled then refined on the exact
circle). The two annotations share one point id per crossing (one `db.points`
row, the junction convention), arcs are preserved through `splitArcOnInsert`,
the per-segment flags are remapped, the hosted openings reflow and the whole
write is one undo step. Cuts / guide lines are not crossed, and
`meshLinesBySegment` is not remapped (like the other insertion paths).

« Dessiner le contour de la bbox » (`DRAW_BBOX_OUTLINE`, same section, 2D
editor): with one or several 3D objects (`OBJECT_3D`) selected, draws the
footprint rectangle of each one (its `bbox`, turned by its `rotation`) as a
closed templateless POLYLINE of the scope (`drawBboxOutlineService`: 4
normalized `db.points` rows + one annotation per object, the remembered
« Dessin » line style, one undo step). Its vertices and segment midpoints are
snap targets — e.g. the centre of a circular object.

« Éclater le composant » (`EXPLODE_COMPONENT`, section « Créer / modifier
depuis la sélection », 2D + 3D): replaces the selected components
(`Features/annotationComponents`) by their generated annotations, turned into
regular annotations — component tags removed, and each one gets its own
`db.points` rows (the first keeps those of the component), so they no longer
move together (`explodeComponentService`). The component itself is deleted,
the freed annotations are selected, the whole is one undo step. Only enabled
on a component with at least one generated annotation, so with « Masquer les
commandes désactivées » on it only shows while a component is selected.

## Drawing commands tag (`tags: ["DRAWING_COMMAND"]`)

Every command that creates, edits or displays annotations carries
`tags: ["DRAWING_COMMAND"]` in its own `commands/<name>/<name>Command.js`,
right under `usesSelection` (factories only forward `tags`), so
`grep -rn '"DRAWING_COMMAND"' src/Features/commandsToolbar/commands` lists
them — at runtime `COMMANDS.filter((c) => hasCommandTag(c, DRAWING_COMMAND))`
(`constants/commandTags.js`). Tagged: the draws, the line / wall / surface
tools, the cuts, the subtraction, the faces, the selection tools, move /
rotate / hide of an annotation and the 2D view toggles, the quality tools,
« Détection auto », the section marks and offset zones, the cut lines and the
mailles. NOT tagged: the grid, the scale figure, the elevation view, the
reference points, the user frame, the base map commands (move / rotate /
point height / blank page / section base map) and the Infos bar toggle.

Rule (`utils/getCommandState.js`): while the scope has no base map
(`ctx.hasNoBaseMap` — same test as `NoBaseMapHint`: no base map visible
in the scope, false while the query loads) a tagged command resolves to
`NO_BASE_MAP_STATE` (`enabled: false`, `hidden: true`): out of the toolbar,
of the group / right-click menus, and its hotkey does not fire, whatever
« Masquer les commandes désactivées » says. The « Commandes » dialog (a
catalog) still lists it. A new command working on annotations MUST carry the
tag; a new tag must be declared in `COMMAND_TAGS` (dev assertion of
`commands/index.js`).

Since 2026-12-24 the desktop toolbar itself renders nothing while
`ctx.hasNoBaseMap` (the hotkeys of the untagged commands stay — « F » =
blank page in the 3D editor), and so do the templates popper
(`PopperMapListings`, except in the SCOPE module) and the base map selector
of the top bar (`useShowMainBaseMapControls`): the "no base map" hint is the
only way forward. Shared test: `baseMaps/hooks/useHasNoBaseMap`. A scope
opened empty also gets every display toggle turned off once
(`viewers/hooks/useResetViewTogglesOnEmptyScope`), and an empty base map
without annotations panel shows `mapEditor/components/StartDrawingHint`.

## Selection filter (`usesSelection`)

Every command definition carries a required boolean tag, written in its own
`commands/<name>/<name>Command.js` (factories only forward it), so
`grep -rn "usesSelection:" src/Features/commandsToolbar/commands` lists the
whole classification:

- `usesSelection: true` — the command acts on the selected annotations or
  reads them: a target (« Dupliquer », « Fusionner », « Simplifier »…), the
  host of a line drawn inside it (« Ajouter une ligne guide »…), a pivot /
  seed of a pick mode (« Soustraire », « Ancrer », « Extruder le long d'une
  ligne », « Fusionner des faces »), the set a tool carries (« Déplacer » /
  « Tourner »), the face locking « Coupe face », or a view toggle of the
  selected annotation (cotes, segment drag, angles padlock). The whole
  « Coupes » section is tagged true as well (« Ouverture », « Couper /
  Retirer / Isoler un segment », « Couper une surface »): these tools cut
  the clicked annotation, not the selection, but they are the natural next
  step on a selected annotation;
- `usesSelection: false` — the command ignores the selection: the draws
  (« Dessiner — … », axes, cut lines, section mark), the other tools whose
  target is the clicked annotation / face (« Joindre », « Extruder »,
  « Isoler une face »), the scene / base map / frame / grid commands, the
  scope-wide ones (« Nettoyer », « Détection des doublons »), the Maillage
  commands and the Infos bar toggle.

Rule (`utils/isCommandShown.js`, called by `CommandsToolbar` only): one
switch, « Masquer les commandes désactivées » (`hideDisabledCommands`).
Off, the toolbar shows every command, selection or not. On, it follows the
context: a command is shown only when it is available, and — while
`ctx.selectedAnnotationIds` is not empty (the shared selection slice, same
source in the 2D and the 3D editor) — only when `usesSelection` is true, or
when the command declares `keepOnSelection: true` (« Grille »: it ignores the
selection, but its nodes are snap targets of the edits of the selected
annotation, so its toggle stays at hand; no selection badge). An
armed command (`state.active`) is always shown so it can be toggled off.
A command may also declare `isOffered(appConfig)`: when it returns false the
organisation's configuration does not provide what the command needs
(« Personnage » without any scale figure in `features.scaleFigures.items`)
and the command is left out everywhere — toolbar, group / right-click menus,
« Commandes » dialog — whatever the switch (`state.hidden`,
`utils/getCommandState.js`).
Groups keep their visible commands only (an empty group disappears), orphan
dividers are dropped.

Not filtered: the right-click shortcuts menu (the user's own list), the group
menus content beyond the rule above, the hotkeys (« D » still draws with a
selection) and the « Commandes » dialog, which lists every command of the
module and marks the `usesSelection` ones with a dashed-frame icon
(`CommandBadges`, tooltip « Agit sur la sélection »). A dev assertion of
`commands/index.js` reports a command without the tag.

## Right-click shortcuts and the « Commandes » dialog

A right click in the 2D editor (`InteractionLayer.handleContextMenu`) or the
3D editor (`MainThreedEditor.handleClick`, `event.button === 2` — a right
drag stays the camera pan) opens the **shortcuts menu**
(`components/MenuCommandShortcuts.jsx`, rendered by `CommandsToolbar`, the
only owner of `ctx` / `deps`): the user's ordered shortcut commands as menu
items, rendered exactly like a group menu (`CommandSlot` under
`CommandMenuContext`), so a `run` command fires and a popup-owning command
opens its popup on the menu anchor (the menu is `keepMounted`). Before the
menu opens, the right-clicked annotation becomes the selection unless it
already belongs to it (a multi-selection containing it is kept); a right
click on empty keeps the selection. The anchor travels through
`contextMenu.anchorPosition` (`Features/contextMenu/contextMenuSlice.js`,
`closeContextMenu` on close); the menu element is a 1×1 fixed anchor portaled
to body. Only the shortcuts present in the module's layout are listed; a
non-relevant command stays visible, disabled with its reason. The footer
« Commandes… » opens the dialog. No menu where the toolbar is hidden
(`useShowCommandsToolbar`). In the 2D editor the right mousedown never starts
a drag (`handleMouseDownCapture` filters `e.button !== 0`).

The **« Commandes » dialog** (`components/DialogCommands.jsx`, full page,
« Quitter » + `Q` through the shared `layout/components/HeaderDialogFullPage`
/ `layout/hooks/useDialogQuitHotkey` also used by the Configuration dialog;
opened by `ButtonOpenCommandsDialog` / the menu footer,
`commandsToolbar.commandsDialogOpen`) is the reference list of the commands
of one module, by section and group (`RowCommand`: checkbox, icon,
label, `CommandBadges` = selection mark + 2D / 3D chip + hotkey letter):

- **module chips** — `ChipsCommandsModule` above the list: one chip per
  module carrying the toolbar (`useViewers()` filtered by
  `utils/isCommandsToolbarModuleKey.js`, also used by
  `selectShowCommandsToolbar`), single choice, reset on every opening to the
  module the dialog was opened from. The list is exactly the toolbar layout
  of the selected module (`getToolbarSections`); Dessin, Zones and the
  business-objects modules share the default layout.

- **search** — a `SearchBar` in the header highlights (`RowCommand.highlighted`:
  `alpha(secondary.main, 0.12)` band + 3px secondary left bar, the selected
  row look of the Contenu tab) the rows matching the label or the helper
  description (`utils/matchesCommandSearch.js`: accent- and case-insensitive,
  every typed word must match); the layout is never filtered, the sections
  stay as landmarks, no match shows a message above the list. The `Q` quit
  letter yields while typing (`isEditableTarget`).
- **helper « i »** — when the org provides a helper for the command, an
  info button at the end of the row opens `DialogCommandHelper` (nested MUI
  dialog: the gif, lazy through `useDataImageUrl`, above the Markdown
  description rendered by `commandHelperMarkdownComponents.jsx` — no images
  in the body). No helper, no button. Helpers come from
  `hooks/useCommandHelpers.js` ← `appConfig.features.commandHelpers`.
- **right-click menu** — the checkbox of a row = offered in the menu; the
  ordered recap on the right (`ListSortableShortcuts`, dnd-kit drag handle,
  remove, « Réinitialiser »). The ordered keys persist per device in the
  toolbar's localStorage entry (`commandsToolbar.shortcutCommandKeys`,
  `setShortcutCommandKeys` / `toggleShortcutCommand`); default
  `constants/defaultShortcuts.js` = `["CHANGE_STYLE"]`, which keeps the
  former right-click « change template » gesture one click away.

### Command helpers (`Data/<org>/commands/`)

Per-org, gitignored, resolved by `appConfig/utils/resolveAppConfig.js`
(`COMMAND_HELPERS_MD_LOADERS`, eager raw Markdown) into
`features.commandHelpers = { basePath: "commands", byKey }`. One file per
command key of the registry:

```
src/Data/edx/commands/
├── CHANGE_STYLE.md
├── CLONE.md
└── assets/
    └── change_style.gif
```

```md
---
gif: ./assets/change_style.gif
---

Applique un autre modèle d'annotation aux annotations sélectionnées…
```

The YAML frontmatter is optional (`gif`, path relative to the `commands`
folder, resolved by `resolveTutorialImagePath` and loaded through the
`Data/**/*.{png,jpg,jpeg,webp,gif}` glob of `dataImageUrlLoaders.js`); the
body is the description (Markdown, searched by the dialog). A file with a
frontmatter only shows the gif alone; a file with neither description nor
gif is dropped (no « i »).

### « Axe de révolution » / « Axe sur plan de coupe »

`commands/revolutionAxis/` (`REVOLUTION_AXIS`, hotkey A) draws a new axis on
a horizontal plan or on a horizontal base map plane of the 3D editor; on a
VERTICAL base map it is disabled with a reason pointing to the next command.
`commands/placeRevolutionAxis/` (`PLACE_REVOLUTION_AXIS`, 2D only, inverted-T
icon `IconPlaceRevolutionAxis`) poses an EXISTING axis of the scope on the
current vertical base map (coupe / élévation): its `Button` always opens a
menu of the scope's axes (`useRevolutionAxes`), disabled while the scope has
none; picking one arms the one-click `REVOLUTION_AXIS_PLACE` tool
(`startPlaceRevolutionAxis`, shared file `revolutionAxis/startRevolutionAxisTools.js`),
whose click creates the `REVOLUTION_AXIS_PLACEMENT` and poses the base map
in 3D. Both commands sit at the end of the « Dessin » section.

### « Changer de style » (`CHANGE_STYLE`)

`commands/changeStyle/`: re-templates the selected annotations (same drawing
shape — `useChangeAnnotationsTemplate`, the batch sibling of
`useChangeAnnotationTemplate`, diff-only patch per compatible row). Two
behaviours in `ButtonChangeStyle` (`useCommandMenu()`):

- in a menu (right-click shortcuts, group menu): the item acts on the
  selection now (selection gate) and opens `MenuPickChangeStyleTemplate` on
  the menu anchor — candidates compatible with at least one selected row, the
  common template highlighted, « · n » suffix on a mixed selection;
- in the toolbar row: toggles the `CHANGE_STYLE` drawing mode
  (`mapEditor.enabledDrawingMode`, constant in `changeStyleMode.js`). The
  drawing helper (`SectionChangeStyleHelper`, through
  `SectionDrawingHelperContent` — docked panel, floating popper, 3D panel;
  title « Changer de style » via `mapEditor/utils/selectDrawingHelperTitle`)
  lists the selection grouped by template and holds the « Changer le style »
  button. A click selects an annotation (shift toggles it,
  `POINTER_CLICK_MODES` / `NO_SMART_DETECT_MODES`, draggables select without
  moving), a click on empty does nothing, Escape leaves the mode and keeps the
  selection; the mode stays armed after a change. The 3D editor ignores this
  2D mode flag: its clicks select as usual.

### « Ajouter un profil » (`ADD_PROFILE_LINE`)

> **Retired from the toolbar**: the command is no longer registered
> (`commands/index.js`) nor placed in `constants/toolbarLayout.js`. The folder
> is kept; the description below is what it does once registered again.

`commands/addProfileLine/`: built by `createPolygonLineCommand` (2D, host
POLYGON / POLYLINE) with a `Button` (`ButtonAddProfileLine`) opening an
intermediate menu on the click anchor:

- « Dessiner un profil » arms the `ADD_PROFILE_LINE` drawing mode (`run`, the
  only behaviour of the hotkey / shortcuts path; a click while armed disarms
  without the menu);
- « Profils existants »: the project's annotations flagged « Profil »
  (`annotation.isProfile`, `annotations/utils/listProfileAnnotations`, shared
  with the Élévation « Choisir un profil » button). Picking one calls
  `applyProfileFromAnnotationService` on the selected POLYLINE (seed segment 0) and sub-selects the new profile line; on a POLYGON host the items are
  disabled (« Réservé aux lignes », the service's contract).

### « Extruder le long d'une ligne » (`EXTRUDE_ALONG_LINE`)

`commands/extrudeAlongLine/` (2D + 3D, next to « Extruder », no hotkey): the
selected POLYLINE is the PROFILE. `run` arms the sweep pick mode
(`mapEditor.sweepProfileAnnotationId`, `mapEditor/utils/sweepPickMode`,
exclusive with the subtraction picks, blocks the plain-letter hotkeys) and
clears the selection; the helper `PopperSweepAlongLineHelper` replaces the
listings popper (chain of `PopperMapListings`, `FloatingHelpersDessin` when
the Dessin panel is docked, the 3D viewers). The next click on an annotation
— 2D `InteractionLayer`, 3D `MainThreedEditor.handleClick` (nearest hit) — is
the GUIDE (POLYLINE / POLYGON): `annotations/services/sweepAlongLineService`
creates a third POLYLINE = independent copy of the guide's ring + the profile
as `profileLines[0]` (the inline-extrusion 3D build), tagged
`sweepSources: { guideAnnotationId, profileAnnotationId }`, template = the
profile's (templateless profile → templateless result, its style copied;
« Changer le modèle » works as usual; a template-level « Profil » flag no
longer hides a swept annotation from the 3D scene). One shot: the result is
selected and the mode exits; a wrong target keeps it armed (toaster), an
empty click or Escape cancels. Profile registration: a « Point de référence »
on the profile → elevation reading (`applyProfileFromAnnotationService`, X =
abscissa, Y = height, seed segment nearest to the base point); none → the
profile stays in place (its plan vertices + vertex offsets as heights, same
base map required). `ToolbarEditAnnotation` shows a « Extrudé le long d'une
ligne » row (`RowSweepSourcesRefresh`) whose « Actualiser la 3D » rebuilds
the ring from the guide and re-applies the profile
(`refreshSweepAlongLineService`, one undo step).

### « Révolution » (`REVOLVE`)

`commands/revolve/` (3D only, next to « Extruder le long d'une ligne », no
hotkey): the selected POLYLINE is the PROFILE, revolved around an axis into a
surface. `run` arms `revolveSlice` (`Features/threedRevolve`, own slice +
overlay, like the blank page placement); `RevolveOverlayThreed` then owns the
pointer and the keys, `SectionRevolveHelper` is the drawing helper.

- 1st click (snapped like the first point of a 3D drawing): a point of the
  axis. `X` / `Y` / `Z`: axis of the user frame through it (Z by default);
  `A` = « Autre »: a 2nd click gives the direction.
- `R` cycles the angle 90 / 180 / 360 (default) / « Autre » (typed value, in
  the helper or with the digits; a negative angle turns the other way).
- Once the axis is known the candidate blinks in fluo green; a click, Space
  or Enter commits, Escape steps back (direction point → axis point → exit).
- Commit (`commitRevolveService` → `writeMesh3dService`): the polyline row
  itself becomes the baked mesh (POLYGON `isMesh3d`, same id / template /
  listing, one undo step). Nothing stays parametric — unlike the
  `REVOLUTION` shape3D, whose axis is always the base map normal.
- Geometry: `threedRevolve/utils/buildRevolveMesh.js` (pure, node test) —
  one quad per profile segment × angular step, triangles at the poles and for
  skew segments, open shell, steps from the « segments per circle » setting
  capped at `REVOLVE_MAX_FACES`.

### « Offset » (`OFFSET`)

`commands/offset/` (2D + 3D, « Dessin » section next to « Crayon » and
« Extruder », hotkey `W`): offsets
a line / an edge by a distance given by the cursor or typed, like SketchUp.
`run` toggles `mapEditor.enabledDrawingMode === "OFFSET"` — one flag for both
editors, no slice. Everything lives in `Features/offset`.

- Stage `PICK`: the hovered line is shown in fluo green; a click freezes it.
  Stage `DISTANCE`: the offset line follows the cursor (side = side of the
  cursor); digits type a distance in meters; a click or Enter commits, Escape
  steps back (distance → pick → exit). Session in
  `services/offsetSessionStore.js` (external store, no Redux).
- Edge scope (`mapEditor.edgeScopeMode`, `ToggleEdgeScope`, shared with the
  edge mode of the « Pinceau », where it replaces the old « Peindre toutes les
  arêtes » switch): `SEGMENT` (the clicked segment; on a surface its ends
  slide along the neighbouring edges), `CONTINUOUS` (the clicked loop —
  contour or one hole — or the whole polyline; default) and `ANNOTATION`
  (contour + every hole).
- The typed distance is kept from one offset to the next until the command
  is left (`isBufferKept`: the next typed key starts a new value).
- The inner lines of a surface are pickable too (source `INNER`,
  `utils/getInnerLineChain.js`): one line, or its chain — the loop a
  previous inward offset left — offset into other inner lines on either
  side, refused outside the surface. In 3D they are picked as lines lying in
  the flat face of the surface (`getLinePaths` of `meshBrushPick.pickEdge`).
- Geometry: `utils/buildOffsetPlan.js` (pure, node tests), frame-agnostic.
  Result kinds: `NEW_POLYLINE` (the source is a line), `INNER_LINE` (surface,
  offset toward the matter), `CONTOUR_REPLACE` (surface, offset toward the
  void: the offset line becomes the contour, the old one an inner line), or a
  refusal (`TOO_LARGE`, `NO_GEOMETRY`).
- Write: `services/commitOffsetService.js`, one undo group. New `db.points`
  rows only — an existing row is never moved (corners shared with neighbours).
- 2D: `OffsetLayer2d` (mounted in `StaticMapContent`), clicks routed by
  `InteractionLayer` (`fireOffsetClick`).
- 3D: `OffsetOverlayThreed` picks the edge with the brush picker
  (`meshBrushPick.pickEdge`) and builds a work frame
  (`utils/buildOffsetWorkFrame.js`): `PLAN` when the edge is the contour of a
  flat 2D annotation (same commit as in 2D), else `FACE` (plane of the
  bordering face). On a `FACE`: inward on an `isMesh3d` host = an edge of the
  mesh (`cutFaceAlongPathService`, `meshOnly`), anything else = a standalone
  templateless 3D polyline (`commitDrawnPolyline`).

### « Ligne auto » (`AUTO_LINE`)

2D only, offered while the displayed base map carries imported vectors
(`getState` returns `NOT_OFFERED_STATE` otherwise). Arms the `AUTO_LINE`
drawing mode and runs the detection (again at each option change, no launch
button): the drawing helper shows the template and the options (line / band,
thickness range, visible zone); the straight and curved walls read from the
vectors flash in green, Space creates them in one batch. Full description:
[`docs/baseMaps/AUTO_LINE.md`](../baseMaps/AUTO_LINE.md).

### « Contour auto » (`AUTO_OUTLINE`)

2D only, sibling of « Ligne auto » (same condition, same helper without the
line / band choice, same Space / Escape). Arms the `AUTO_OUTLINE` drawing
mode: the outer walls of the main building read from the vectors flash in
green as bands, as continuous as possible, main line on the inner face of
the wall. `isAutoWallMode` (`commands/autoOutline/autoOutlineMode.js`) tests
both modes in the editors. Full description:
[`docs/baseMaps/AUTO_OUTLINE.md`](../baseMaps/AUTO_OUTLINE.md).

### « Fusionner les annotations » (`MERGE`)

`commands/merge/` (2D + 3D, SELECTION group, no hotkey): merges the selected
annotations into one. Hybrid, resolved by the pure
`resolveMergeSelection.js` (`resolveMergeTarget(ctx)` → `{ mode: "2D" |
"MESH", annotations: [seed, …] }` or an `unavailable` reason):

- **2D** (`useMergeAnnotations`, unchanged): lines only or surfaces only, no
  mesh, and in the 3D editor the same `offsetZ` / `height`, no vertex
  offsets, same stroke width for polylines — the result stays a parametric
  annotation.
- **MESH** (3D editor only, `threedMergeFaces/services/mergeAnnotationsToMeshService`):
  the seed receives the union mesh (`writeMesh3dService`, becomes / updates
  its `isMesh3d`), the others are deleted, one undo step. Any contact counts
  (face, edge, vertex); two closed solids whose volumes overlap are unioned
  by CSG, the rest by the planar merge of `mergeMesh3dSolids`; disjoint
  objects are refused with a toast. In the 2D editor the button is disabled
  with « Fusion en maille disponible dans l'éditeur 3D ».

Template rule (both modes, `resolveMergeTemplate`): one template at most —
all alike, all template-less, or one template plus template-less shapes,
which take it (the seed is the first selected annotation carrying it). The
former `templateIds.size !== 1` gate refused template-less selections.
Details and limits: `src/Features/threedMergeFaces/README.md`.

### « Couper » (`CUT_BY_ANNOTATION`)

`commands/cutByAnnotation/` (3D editor only, « Coupes » section, hotkey
« C »): the selected annotation cuts every annotation displayed in the 3D
scene that it intercepts (`annotationCut/services/cutAnnotationsByAnnotationService`).
A planar cutter going through an annotation leaves two annotations, and so
does any other open surface (curved or multi-segment sheet wall, swept
sheet, open mesh); a volume cutter splits what is inside it from what is
outside; each piece is an `isMesh3d` annotation, the cutter is kept, one undo
step. A plane or surface that stops inside an annotation does not cut it
(toast). A volume that only touches an annotation (faces lying on each
other) leaves its imprint on it: the outline of the contact becomes edges of
its mesh, same annotation. « C » used to
be « Coupe face » (`FACE_CUT`), which has no hotkey any more; the command
yields the letter to « Copier » of the 3D « Déplacer » and to « Ligne de
coupe » in the Maillage module. Details: `src/Features/annotationCut/README.md`.

### « Intersection » (`INTERSECT`)

`commands/intersect/` (3D editor only, « Coupes » section, no hotkey): arms
a 3D tool mode (`threedEditor.intersectMode`) on two or more selected
annotations. They turn see-through and the curve along which they go through
each other blinks in fluo green; the drawing helper holds the option
« Transformer en mesh les objets 3D paramétriques ». Espace draws the curve
as edges of every mesh in one go, Escape leaves without writing. Unlike
« Couper », nothing is split apart: every annotation stays one `isMesh3d`
annotation, and the part of a face on each side of the curve can then be
selected and deleted. Exact face-by-face computation, no boolean; one undo
step. Details: `src/Features/annotationIntersection/README.md`.

### « Ouverture rectangulaire » (`RECT_OPENING`)

`commands/rectOpening/` (3D editor only, Dessin module, « Soustraction /
Évidement » section, hotkey « O » in the 3D editor — the 2D « O » is
« Ouverture », `CUT` —, no selection needed): arms its own slice
(`rectOpening`, like the blank page placement and « Révolution »). A
rectangular opening follows the cursor, glued on the face under it, its box
pulsing in neon green. L / H / P then a value (metres) set its width, height
and depth, R turns it by 90°, N picks its plane (Auto → Z → X → Y), A the
point held by the cursor (centre or the middle of a side, red dot). A click, Space or
Enter carves the box for good out of every annotation it goes through — the
boolean of « Soustraire définitivement », no cutter annotation, no relation,
one undo step — and the tool stays armed. Details:
`src/Features/threedRectOpening/README.md`.

### « Ajouter un groupe » / « Gérer les groupes » (`ADD_ANNOTATION_GROUP`, `MANAGE_ANNOTATION_GROUPS`)

Section « Groupes » of the default layout (`Features/annotationGroups`). A
group is a named row of the **scope** (`db.annotationGroups`:
`{id, projectId, scopeId, name, orderIndex}`, Dexie v51), sorted by a
fractional index (`orderIndex`, `sortAnnotationGroups` — char-code compare,
never `localeCompare`). An annotation belongs to at most one group
(`annotation.annotationGroupId`, not indexed); an id pointing at a deleted
group reads as « no group » (`getAnnotationGroupKey`), so deleting a group
rewrites no annotation. The rows ship in the Krto zip, the project export
and the scope duplication.

- « Ajouter un groupe » (`usesSelection: true`) opens
  `DialogCreateAnnotationGroup`: a name, and — with annotations selected — a
  ticked checkbox moving them into the new group (one transaction).
- « Gérer les groupes » opens `DialogManageAnnotationGroups`: drag to reorder
  (only the moved row is written, `useReorderAnnotationGroups`), rename in
  place, delete in two clicks, add at the end. Read only in a read-only scope.
- Both dialogs are mounted once by the toolbar
  (`DialogsAnnotationGroupsFromCommand`) and opened through the slice
  (`commandsToolbar.annotationGroupsDialog`: `"CREATE" | "MANAGE" | null`).
- `ToolbarEditAnnotation(s)` carry `ChipAnnotationGroupSelector` next to the
  layer chip: the group of the selection, a menu to move it into another
  group / out of any group / into a group created on the spot.

Business objects: `businessObject.splitByGroup` (« Décomposer par groupe »
switch of the « Quantités » tab) makes `computeBusinessObjectQties` (given
`annotationGroups`) also return `qtiesByGroupKeyByObjectId` — the same rollup
per group of the feeding annotations, parts and painted parts going to the
group of their host. `getBusinessObjectGroupQtyRows` turns it into rows (the
groups' order, then « Sans groupe »), shown in italic light grey under the
object's row in the tree (`BusinessObjectTreeItem`) and under the switch. A
constant formula (hand-entered quantity of a template) counts once in each
group holding annotations of that template.

Two other writers feed the groups:

- a business objects library row may carry `splitByGroup: true`
  (`Data/<org>/businessObjects/*.js`, kept by « Ajouter aux favoris »):
  the row is created with the switch on;
- an auto-annotation procedure may return
  `annotationGroups: [{ name, annotationIds }]` (`useAnnotationsAutoRun`):
  the scope's groups are looked up by name, the missing ones created
  (`ensureAnnotationGroupsByNameService`), and the listed annotations —
  created by the run or already existing — join them. « Cuvelage auto »
  names one group per pit size this way (`getPitGroupName`: « Fosse 1m x 1m
  x ht. 2m », the two plan sides sorted, a complex pit named after its
  surface) holding the pit floor, its wall and its vertical angles.

## Command contract

`commands/<name>/<name>Command.js` — pure metadata, no hook:

```js
export default {
  key: "HOLLOW_OUT",
  usesSelection: true,            // REQUIRED — kept by the context filter on a selection
  tags: ["DRAWING_COMMAND"],      // on every command working on annotations (hidden without base map)
  label: "Évider (…)",            // tooltip + menu text
  getLabel: (ctx) => string,      // optional: toolbar / shortcuts label following the context
  Icon: IconHollowOut,            // component (or `icon` element on variants)
  editors: ["2D", "3D"],          // default both; elsewhere disabled with a reason
  hotkey: { key: "e", editors: ["2D"], plainOnly, yieldWhen(state, ctx), showBadgeWhen(ctx) },
  getState: (ctx) => ({ enabled, reason?, active? }),   // PURE
  run: (ctx, { dispatch, store, getThreedEditor, updateAnnotation, toggleStripType }, variantKey?) => void,
  Button: ButtonHollowOut,        // OR a component for popup / hook commands
  variants: (ctx) => [{ key, label, Icon | icon }],     // split button
  getActiveVariant: (ctx) => variant,
};
```

Rules (asserted in dev by `commands/index.js`):

- unique keys; a boolean `usesSelection` on every command; every command appears in at least one layout of
  `constants/toolbarLayout.js`, at most once per layout;
- a command with a `hotkey` has a pure `run` (the window listener calls it
  outside React); a popup-owning command exposes `Button` (`{ command, ctx,
deps, state, hotkeyLabel }`) and **never returns null** — it renders
  `CommandButton` with `state.enabled = false` + reason instead;
- a `Button` reads annotations / base map / permissions from `ctx`, never
  through its own `useAnnotationsV2` / `useMainBaseMap`; template pickers go
  through `MenuPickAnnotationTemplate` / `ListPickAnnotationTemplate` (their
  queries only run while the popup is open);
- popups anchor on the `anchor` argument of `onClick(event, anchor)` (the
  group button when launched from a group menu), never `event.currentTarget`.

Shared `getState` bricks: `utils/drawToolCommandState.js` (drawing tools:
`showDrawingTools`, armed draw / 3D tool), `utils/selectionCommandState.js`
(selection: loading, editable, types, targets; 3D meshes — `isMesh3d` — are
excluded unless the command only writes a relation and opts in with
`allowMesh3d`: SUBTRACT / SUBTRACT_FROM, or reads the footprint of the mesh
and opts in with `mesh3dPlan`: CLONE / CONTOURS, see below),
`utils/createToolGroupCommand.js` (a `DRAWING_TOOLS_BY_TYPE` group with its
variants), `utils/createPolygonLineCommand.js`, `utils/createViewToggleCommand.js`.

## « Dupliquer » on faces / edges selected in 3D

`ctx.mesh3dParts` (`{ annotationId, faceIndices, edges }`, null without any)
holds the faces / edges selected in 3D on the single selected annotation: one
face by a second click, that face with the edges bounding it by a double-click
(`getMesh3dFacesBorderParts`), then shift+clicks to remove / add parts. The
selection toolbar (`ToolbarEditMesh3dParts`) shows them as two sections,
« Faces » and « Arêtes », each with a cross dropping that kind.

« Dupliquer » (`CloneAnnotationFlow` → `useCloneAnnotation3d`) then asks for a
template and creates, in one undo step and with one annotations trigger:

| Selection       | Target « Surface » (POLYGON templates) | Target « Ligne » (POLYLINE templates) |
| --------------- | -------------------------------------- | ------------------------------------- |
| faces only      | one surface per face                   | one closed polyline per face ring     |
| edges only      | —                                      | one two-point polyline per edge       |
| faces and edges | one surface per face                   | one two-point polyline per edge       |

The copies of one batch share their corner points (`batchPointIds` of
`insertOrReusePoints`), whatever « Conserver les points d'origine » says about
the source's points. The part selection is kept after the clone, so a mixed
selection can be duplicated twice (faces, then edges).

## « Dupliquer » / « Contours » on a 3D mesh: its plan projection

A 3D mesh (`isMesh3d`) selected as a whole — no face / edge selected in 3D —
enters « Dupliquer » and « Contours » as its plan projection:
`getMesh3dPlanAnnotation` (annotationMesh3d/utils) returns the mesh as a
plain flat POLYGON (its `points` / `cuts` are the projection, the mesh fields
are dropped, `offsetZ` kept), and `getTargets(ctx, types, { mesh3dPlan: true })`
maps the selection through it. « Dupliquer » then offers the usual Surface /
Ligne / Bande targets; the copy always gets points of its own
(`ownPointsOnly` / `ownPointsAnnotationIds`: the projection points are
re-minted at every write of the mesh, « Conserver les points d'origine » is
hidden). A mesh whose projection is a segment (`mesh3dPlanIsSegment`) stays
excluded.

## Context (`hooks/useCommandsContext.js`)

One `ctx` object per toolbar render: editor / module, interaction modes, the
resolved selection (`selectedAnnotations`, `selectedAnnotation` with its
template, `selectedPart`, `facePart`, `mesh3dParts`, `annotationsLoading`), `baseMap` /
`meterByPx` / `hasScale`, `selectionEditable` / `readOnlyReason`, the armed
draw (`enabledDrawingMode`, `activeToolType`) / 3D tool, the view toggles.
It holds the single `useAnnotationsV2` / `useMainBaseMap` /
`useAnnotationPermissions` of the toolbar.

## Commands fired from outside the toolbar (« Commande » block of an info)

The mounted `CommandsToolbar` publishes its `{ ctx, deps }` in
`services/commandsRuntimeRegistry.js` (read in React with
`hooks/useCommandsRuntime.js`; null while no toolbar is mounted). The
`COMMAND` block of an info (`Features/comments/components/CommentBlockCommand.jsx`,
block `{ commandKey }`, picked with `components/MenuPickCommand.jsx`) renders
the command through `CommandSlot` inside a `CommandMenuContext` of variant
`"menu"` with a `renderItem` (its own button look): same `getState` — a
command needing a selection is disabled with its reason — same `run` /
`Button`, popups anchored on the block. No toolbar = the button is disabled
(« Commande indisponible dans ce module »). Never mount a second
`useCommandsContext` for this.

## Hotkeys (`hooks/useCommandsHotkeys.js`)

One window keydown listener (capture): for the pressed letter, in registry
order, the first command whose hotkey matches the displayed editor, whose
shared guard passes (`utils/canFireCommandHotkey.js`: no modifier, no
repeat, no text input, no open popup, no armed draw / paste / subtract, no
walk, no docked template detail), whose `getState` is enabled and whose
`yieldWhen` does not yield, runs and consumes the event. Each render
publishes the claimed letters (`utils/hotkeyClaims.js`);
`useRightPanelToolHotkeys` yields on them (E = Évider 2D / Extruder 3D,
A = Axe…).

Several commands may share a letter: each one yields (`yieldWhen`) when it is
not the one to fire and badges the letter only then (`showBadgeWhen`).

« D » is the « Crayon » command's (`commands/drawPencil/`, `DRAW_PENCIL`, 2D
and 3D editors, first button of the « Dessin » section); the « Dessiner — … »
commands (`utils/createTemplatelessDrawCommand.js`) carry no hotkey, except
« Q » on « Dessiner — Cote » (`DRAW_COTE`, 3D editor): the letter belongs to
the bottom-left « Cote » button (`ButtonQuickCoteThreed`, which shows it) and
is never badged on the toolbar button (`showBadgeWhen: () => false`).

### Bands (STRIP) drawn in the 3D editor

The band tools of a line (« Bande » B, « Bande (2 clics) ») work in the 3D
editor for the « Dessiner — Ligne » command, the « Crayon » and the line
templates: a STRIP draft rides the 3D line flows
(`threedDrawing/utils/templateFaceDrawSelectors.js`, `isLineDraftType` /
`isStripDraftFor3d`).

- Preview (`DrawingOverlayThreed`, `utils/buildStripPreviewRails.js`): the
  drawn vertices are one edge of the band, the other edge is its offset in the
  plan of the host base map, each station at its own altitude — the model of
  the committed band. « S » flips the side (`stripOrientation`, as in 2D).
- Commit (`commitDrawnPolylineService`, `utils/resolveStripCommit.js`): a
  STRIP with the draft's `stripOrientation` (remapped when the band closes on
  its first point, so it stays on the side drawn). Vertices at different
  altitudes get a per-point `offsetBottom` above the lowest one (`offsetZ`);
  the template `height` is kept. A vertical segment has no band: its second
  vertex is dropped.
- Render: a band without height reads `offsetBottom + offsetTop` per station
  (`geometry/utils/buildSlopedStripMesh.js`, `getStripStationZ`).

### « Crayon » (`Features/pencil`)

A templateless line draft flagged `isPencil` (`utils/startPencilDraw.js`):
drawn with the line tools — bands included — minus the brush and the
vectorization tools (`constants/pencilTools.js`, own session key
`DRAW:PENCIL`). A band (« Bande » / « Bande (2 clics) », STRIP draft) is
committed as drawn in both editors: a templateless STRIP, never an inner line,
an edge of a face nor a surface. The commit
(`hooks/useHandlePencilCommit.js`, routed from `handleCommitDrawing` of
`MainMapEditorV3`) decides what the trace becomes, in one undo step:

- the trace is split against the POLYGONs underneath
  (`utils/splitPencilPath.js`, arcs flattened): the pieces on a surface become
  inner lines of that surface (`commitInnerLineService` — a closed loop makes
  a zone), the pieces outside become templateless lines, the pieces running
  along a contour are dropped;
- with no surface underneath, the trace is committed as drawn: a templateless
  line, or a templateless surface (POLYGON) when closed.

Hosts are the surfaces the « Ligne intérieure » command accepts (no mesh, no
iso-height / profile lines, no offset zone).

In the 3D editor the same draft rides the templateless 3D drawing
(`startPencilDraw(…, { threed: true })`: line, segment, rectangle and
centre / radius circle tools) and its commit is `commitPencil` of
`threedDrawing/hooks/useDrawingPointerHandlers.js`:

- a trace with a vertex on an annotation (face, vertex or edge snap) is first
  tried as an edge of that annotation's mesh (`cutFaceAlongPathService` with
  `meshOnly`, no locked face): the annotation becomes — or stays — a mesh
  whose face is split in two by an edge-to-edge trace (a closed loop inside
  a face makes an inner face). Still ONE annotation: never the two-annotation
  plan split of « Coupe face »;
- the trace may run over SEVERAL faces of that annotation (top, then down a
  side…): `annotationMesh3d/utils/splitMesh3dAlongPath.js` walks it in
  stretches — the longest run of segments one face carries — and splits each
  face in turn, the junction points landing on the shared edges. All or
  nothing: a segment off the faces, or a path end left inside a face (a mesh
  stores no free edge), cuts nothing; a segment along an existing edge is
  skipped. One host only: a trace over two annotations cuts nothing;
- when it cuts nothing (dangling end, a segment off the faces, nothing
  underneath) the trace is committed as drawn, without a warning: a
  templateless surface (POLYGON) when closed — a closed line when the loop
  has no surface encoding —, a templateless line otherwise.

Unlike the 2D commit, a 3D trace overflowing a face is not split at its
contour: it stays one line.

## Adding a command

1. `commands/<name>/<name>Command.js` (+ `Button<Name>.jsx` if it owns a
   popup or needs hooks) following the contract above — tag it
   `usesSelection: true | false` (see « Selection filter »).
2. Register it in `commands/index.js` (order = hotkey resolution order).
3. Place it in `constants/toolbarLayout.js` (alone, or in a group).
