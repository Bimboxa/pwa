# hostParts — peindre une partie d'un polygone (pinceau 2D)

Le « Pinceau » (`MESH_BRUSH`) armé dans l'éditeur 2D sait, en plus de
convertir / dupliquer une annotation entière (`meshPaint/README.md`,
« Pinceau en 2D »), **peindre une partie d'un POLYGON** : une annotation du
gabarit armé est créée sur la partie, **reliée à son hôte**.

## Usage

- Aide au dessin : bascule **« Partie / Annotation »** (« Partie » par défaut)
  (`mapEditor.templateBrushTargetMode`, persistante). « Annotation » =
  convertir / dupliquer. « Partie » = ce module.
- La **forme du gabarit** décide de la partie pincée :
  - gabarit **Surface** → une **zone** : face délimitée par le contour, les
    ouvertures (`cuts`) et les lignes intérieures (`innerLines`). Sans ligne
    intérieure, la zone est la surface entière (trous compris) ;
  - gabarit **Ligne** → un **segment** : arête du contour, arête d'ouverture,
    ligne intérieure.
- Gabarit **Ligne** : mêmes options que le pinceau 3D (carte « Options de
  peinture ») — la **portée** « Arêtes peintes » (`mapEditor.edgeScopeMode` :
  un segment / le contour ou l'ouverture / toutes les arêtes) et **« Créer une
  annotation »** (une ligne indépendante au lieu d'une partie reliée). Les
  segments des **lignes et bandes** sont aussi des cibles. Voir
  `segmentBrush/README.md`.
- Survol : la partie est surlignée en vert fluo `#76ff03` (bord 1 px + fond
  transparent pour une zone, trait pour un segment).
- Clic : partie nue → annotation créée ; déjà peinte avec le **même** gabarit
  → retirée (toujours) ; avec un **autre** gabarit → selon la bascule
  **« Ajouter / Remplacer »** de l'aide (`mapEditor.templateBrushPartMode`,
  « Ajouter » par défaut) : la nouvelle annotation s'empile sur la partie
  (plusieurs gabarits sur une même partie, un seul exemplaire par gabarit),
  ou prend la place des autres. Un pas d'undo.
- **Hôte visé** (`utils/isBrushHostCandidate`, `HostPartBrushHoverLayer`) :
  - par défaut, le polygone **du dessus sous la souris** (dernier dessiné),
    **partie peinte comprise** : une zone peinte peut elle-même être peinte
    (chaîne d'hôtes). Seule exception : une partie peinte avec le gabarit armé
    est traversée (on vise son hôte), pour qu'un second clic la retire au
    lieu de la peindre sur elle-même ;
  - réglage avancé du gabarit **« Hôtes du pinceau »**
    (`annotationTemplate.brushHostTemplateIds`,
    `FieldAnnotationTemplateBrushHosts`) : gabarits des **seuls** hôtes que
    le pinceau de ce gabarit peut peindre. Les parties déjà peintes sur
    l'hôte deviennent transparentes au pinceau : deux « matériaux » limités
    au gabarit de l'hôte s'empilent sur la même zone sans se poser de
    question.
  - **groupe exclusif** (`annotationTemplate.brushExclusiveGroup`, posé par
    un plugin — option `exclusiveGroup` de `templates.ensure`) : une seule
    annotation des gabarits du groupe par partie. Peindre un autre gabarit du
    groupe prend la place du premier, quelle que soit la bascule
    « Ajouter / Remplacer » (`paintHostPartService`). Exemple : le type de
    renfort d'une zone de calcul.
- Chaîne d'hôtes : la suppression d'un hôte emporte toute la chaîne
  (`collectHostPartDescendants`), le déplacement aussi (`followerIds`), et
  une zone peinte divisée emporte une copie des zones peintes sur elle.
- Panneau de l'hôte : section **« Parties peintes »**
  (`meshPaint/components/SectionAnnotationPaintedParts`), « Tout retirer »
  les supprime aussi. Panneau de la partie : section « Partie peinte » avec
  le lien vers l'hôte (`SectionAnnotationHostPart`).

## Modèle

Une partie peinte est une annotation ordinaire (POLYGON pour une zone,
POLYLINE / STRIP pour un segment), marquée :

```js
autoCreatedFrom: <id de l'hôte>,
autoGenKind: "PART_BRUSH",
hostPart: { kind: "ZONE", vertexIds, seed: [x, y], ring: [[x, y]] }
        | { kind: "SEGMENT", source: "CONTOUR" | "CUT" | "INNER_LINE",
            startPointId, endPointId, innerLineId?, a: [x, y], b: [x, y] }
```

- Elle **partage les refs de points de l'hôte** (sommets de contour,
  d'ouverture, `innerPoints`) — même principe que les composants
  (`annotationComponents`) : déplacer un sommet de l'hôte la déplace sans rien
  recalculer. Ses refs ne portent ni `offsetTop` ni `offsetBottom`.
- Les coordonnées de `hostPart` (normalisées comme `db.points`) sont un
  **instantané** de la partie, lu uniquement par la synchro.
- Sa **géométrie est verrouillée** : pas d'édition du contour
  (`NodeAnnotationStatic` → `disableContourEditing` : ni sommets, ni segments,
  ni lignes intérieures), pas de déplacement seule
  (`MainMapEditorV3` wrapper, `commitAnnotationsTransform2d`). Quand l'hôte est
  transformé, `commitWrapperTransform` ne duplique pas les points partagés
  avec ses parties (elles suivent). Son **contenu reste éditable** : lignes de
  calepinage, lignes guides et lignes iso-hauteur (sélection, déplacement,
  sommets, propriétés) — leurs points lui sont propres.
- Supprimée avec son hôte (`useDeleteAnnotations`, même groupe d'undo).

## Synchro avec l'hôte

`hooks/useHostPartsSync` (monté par `HostPartsSync` dans `MainAppLayout`) :
un watcher `liveQuery`, comme `useComponentsSync` — aucun appel aux sites
d'écriture. Pour chaque hôte, `utils/planHostPartsSync` (pur) :

1. **par ids** : la zone de même ensemble de sommets, le segment de mêmes
   extrémités → seuls les refs / l'instantané sont rafraîchis (sommet déplacé,
   trou ajouté dans la zone → `cuts` de la partie mis à jour) ;
2. sinon **par l'instantané** (une édition de topologie ne déplace pas les
   points) : toutes les zones dont la graine tombe dans l'ancien contour (ou
   qui contiennent l'ancienne graine), tous les segments posés sur l'ancien.
   Plusieurs parties = la partie a été **divisée** (nouvelle ligne intérieure,
   sommet inséré) : la première reprend l'annotation, une copie est créée par
   partie supplémentaire. Couvre aussi les ids re-mintés (encoche d'ouverture) ;
3. plus aucune partie → annotation supprimée ;
4. deux parties du même gabarit qui finissent sur la même partie (ligne
   retirée) → une seule est gardée ;
5. une **copie** (dupliquer, coller…) porte les marques mais ses propres
   points : elle est **détachée** (marques retirées), elle devient une
   annotation ordinaire.

Écritures : `services/applyHostPartsSyncService`, une transaction
`tx.skipUndo` (annuler l'édition de l'hôte re-dérive les parties).

## Fichiers

- `utils/buildHostPartsModel` — modèle géométrique d'un hôte (ligne résolue en
  pixels, ou ligne Dexie + positions normalisées).
- `utils/computePolygonZones` — zones (clé, surface, validité), sur le calcul
  partagé `geometry/utils/partitionPolygonIntoZones` (aussi derrière les zones
  intérieures de `innerLines/utils/computeInnerLineZones`) :
  `partitionPolygonByInnerGraph` nourri des ouvertures comme arêtes, fusion des
  faces séparées par une arête auxiliaire, retrait des faces-ouvertures,
  ouvertures isolées = trous de la zone.
- `utils/getPolygonSegments` — segments (les arêtes d'ouverture sont coupées
  aux `innerPoints` posés dessus).
- `utils/pickHostPart`, `components/HostPartBrushHoverLayer` — survol
  (monté dans `StaticMapContent`, publie dans `utils/hoveredHostPartStore`).
- `hooks/useHostPartBrushClick` → `services/paintHostPartService` — clic.
- Tests : `node --test src/Features/hostParts/utils/hostParts.test.mjs`.

## Limites V1

- Hôte d'une partie reliée : POLYGON plat uniquement (pas `isMesh3d`). Une
  POLYLINE / STRIP n'héberge pas de partie : son segment prend le gabarit
  (`segmentBrush`).
- Arcs : une arête courbe est traitée par sa corde (survol et zone).
- Deux lignes qui se croisent sans point commun : la zone n'est pas peignable
  (toaster).
- Les découpes de hauteur (`heightCuts`) ne délimitent pas de zone.
- Une partie dont le gabarit est masqué n'est pas chargée dans l'éditeur :
  un déplacement de l'hôte duplique alors ses points et la synchro la
  re-rattache par l'instantané (au risque de la perdre si l'hôte a bougé loin).
- Chaîne d'hôtes : un **segment** peint sur une zone peinte n'est pas recopié
  quand cette zone est divisée (seules les zones le sont). « Parties
  peintes » d'un hôte ne liste que ses parties directes.
- En 3D, une partie est une annotation ordinaire (pas de traitement dédié).
