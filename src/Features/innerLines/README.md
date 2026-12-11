# innerLines — zones intérieures d'une surface

Les **lignes intérieures** (`annotation.innerLines`) d'un POLYGON relient des
sommets du contour et / ou des points intérieurs (`annotation.innerPoints`).
Elles découpent la surface en **zones**. Ce document décrit les zones : leur
calcul, leur sélection en 2D et les deux façons de régler leur hauteur.

## Calcul des zones

`computeInnerLineZones` (pur, testé) s'appuie sur le calcul de zones partagé
`geometry/utils/partitionPolygonIntoZones` — le même que les parties du
pinceau 2D (`hostParts/utils/computePolygonZones`). Ce noyau part de la
partition du maillage (`partitionPolygonByInnerGraph`), nourrie des ouvertures
comme arêtes, et **fusionne les faces brutes** : la partition ajoute des arêtes
auxiliaires (pointe d'une ligne pendante, pont d'une boucle isolée) qui ne sont
pas des limites pour l'utilisateur. Une boucle fermée au milieu d'une dalle
donne donc deux zones : la boucle, et le reste de la dalle avec la boucle en
trou.

- Les **ouvertures sont des limites**, comme les lignes : deux lignes qui
  s'arrêtent sur le bord d'une ouverture séparent bien deux zones, une
  ouverture isolée dans une zone en est un trou. Les sommets d'une ouverture ne
  sont jamais des coins de la zone (le mode « Continu » ne les touche pas).
  Une ouverture à cheval sur le contour reste hors du graphe : elle est
  seulement soustraite (`polygons`).

- Seules les lignes **dessinées** délimitent des zones. Les lignes automatiques
  (`isAuto`) sont recalculées après chaque changement de hauteur : elles
  re-découperaient la zone qu'on vient d'éditer.
- Moins de deux zones : aucune zone (rien à choisir).
- Les zones ne sont **pas stockées** : elles sont recalculées à la résolution
  (`useAnnotationsV2`, `resolveAnnotationRowForBuild`) et dans
  `NodePolylineStatic` pour suivre les aperçus de drag.

```js
annotation.innerLineZones = [
  {
    key,               // "Z:<hash des ids des coins>" ou "F:<id de l'entrée>"
    points, holes,     // anneaux de la zone (pixels) : une ouverture dedans
                       // est un trou, une ouverture au bord modèle l'anneau
    polygons,          // [{ points, holes }] toutes ouvertures retirées
    cornerIds,         // ids des points du contour / intérieurs sur ses anneaux
    arcPointIds,       // points de contrôle des arcs de son contour
    interiorIds,       // points intérieurs strictement dedans
    labelPoint, area,
    delta, side, faceEntryId, // mode « Décaissé »
  },
];
```

La clé n'est jamais un index : elle survit aux déplacements et aux changements
de hauteur. Elle change quand une ligne ajoutée ou supprimée modifie les coins
de la zone (la sous-sélection tombe alors, sans écriture périmée).

## Sélection 2D

Sur l'annotation sélectionnée, `NodeInnerZonesStatic` (calque `HIT`) pose une
surface cliquable par zone, juste au-dessus du remplissage : segments,
ouvertures, lignes intérieures et sommets sont peints après et restent
cliquables. Part id : `{annotationId}::INNER_ZONE::{key}`
(`innerZonePartIds`). `useSelectedAnnotationPart` renvoie `kind: "INNER_ZONE"`
et la barre flottante affiche `ToolbarEditInnerZone`.

## Hauteur d'une zone

La barre s'ouvre sur « Décaissé ». Les deux champs sont ceux de la ligne du
polygone (`FieldAnnotationHeight`, validation à la sortie du champ ou Entrée).

| Mode | Effet | Stockage |
|---|---|---|
| « Continu » | la hauteur est écrite sur tous les points de la zone ; les zones voisines qui partagent ces points se mettent en pente | `offsetTop` des points (`setInnerZoneHeightService`, une écriture, un undo) |
| « Décaissé » | la zone monte / descend en bloc, des contremarches ferment la marche ; côté haut ou bas pour un prisme | `annotation.innerLineFaces` (`updateInnerZoneFaceService`) |

```js
// delta d'une zone : une graine (UN point de db.points) posée dans la zone
annotation.innerLineFaces = [{ id, points: [{ pointId }], delta, side }];
```

Même forme que `heightCutFaces`, dans un tableau séparé. **Tout service qui
déplace, duplique, colle ou remappe des points et qui liste `heightCutFaces`
doit lister `innerLineFaces`.** Un delta remis à 0 supprime l'entrée (touche
Suppr sur la zone, ou bouton de la barre).

En mode « Continu », une ligne « Niveau » (`isoHeight`) dont une seule
extrémité appartient à la zone perd son drapeau.

### Depuis la 3D : « Extruder » (E)

Dans l'éditeur 3D, l'outil « Extruder » survole **une zone à la fois** dès que
la surface en a au moins deux (kind `ZONE` de
`threedExtrude/hooks/useExtrudePointerHandlers`, zone sous le curseur :
`innerLines/js/getInnerZoneFaceRegion`). Le pousser / tirer s'ajoute au
delta « Décaissé » de la zone (`updateInnerZoneFaceService`, côté de la zone
inchangé). La hauteur de la surface entière se règle alors dans ses propriétés.

Zone **tirée vers le haut depuis une surface plate** (hauteur 0) : elle monte
comme un volume, pas comme un morceau de feuille soulevé. La surface prend la
hauteur de sa zone la plus haute et les autres zones sont décaissées d'autant
(`threedExtrude/utils/resolveZoneExtrusion`, une seule annulation) — la même
forme qu'en partant d'un bloc dont on pousse les autres zones vers le bas.

Des lignes intérieures **plates** (aucune hauteur sur un point intérieur,
aucune zone décaissée) n'empêchent plus de figer la surface en maillage 3D
(`isAnnotationConvertibleToMesh3d`) : ses zones deviennent des faces du
maillage (`convertObject3DToMesh3d`, `userData.innerZonesLocal`). Une ligne qui
ne délimite aucune zone n'est pas conservée.

## Transformer une zone en trou

Le bouton « Trou » de la barre (`convertInnerZoneToCutService`, un seul undo)
transforme la zone en ouverture (`annotation.cuts`) :

- l'anneau du trou reçoit ses **propres points** (un sommet d'ouverture n'est
  jamais une extrémité de ligne) ;
- les lignes de la boucle, les lignes et points intérieurs à la zone et son
  delta « Décaissé » sont supprimés ; les lignes restantes sont recoupées
  (`clipInnerLinesAfterCutChangeService`) ;
- un coin de la boucle qui porte une hauteur, ou encore utilisé par une autre
  ligne, reste un point intérieur sur le bord du trou.

Disponible seulement pour une boucle fermée de lignes intérieures, sans coin
sur le contour, sans ouverture sur son bord et sans trou
(`canConvertInnerZoneToCut`).

## Maillage et quantités

`triangulateAnnotationGeometry` reçoit `innerGraph.zones` (uniquement si une
zone a un delta, le chemin par défaut est inchangé) :

- chaque triangle est rattaché à sa zone par son centroïde ;
- les sommets d'une zone décalée sont dupliqués à son niveau ;
- une contremarche est émise le long de chaque arête partagée par deux zones de
  niveaux différents ; les murs du pourtour suivent la zone qu'ils bordent ;
- sortie : `innerStepsApplied`, `riserRange`, `areaRisers` (hors `areaSides`).

`getAnnotationQties` : `surfaceDeveloped` gagne les contremarches, la `surface`
en plan est inchangée. En 2D, le calque `INK` de `NodeInnerZonesStatic` teinte
les zones décalées et affiche leur delta.

## Limites

- Le mode « Décaissé » est ignoré quand des courbes de niveau, une coque ou une
  ligne de pente pilotent la surface, sur un `isMesh3d`, et si la partition
  échoue.
- Découpes de hauteur (`heightCuts`) et lignes intérieures ne se combinent pas.
- Une zone décaissée sur une surface en pente est décalée parallèlement : ce
  n'est pas un palier horizontal.
- Une zone coupée en deux par une nouvelle ligne : seule la moitié qui contient
  la graine garde son delta.
- Pas de sélection de zone en 3D ; les poignées 3D des sommets et arêtes
  restent au niveau de base.

## Tests

```bash
node --test src/Features/innerLines/utils/computeInnerLineZones.test.mjs
node --test src/Features/innerLines/utils/innerZoneSteps.test.mjs
```
