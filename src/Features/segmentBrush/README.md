# segmentBrush — le Pinceau « Ligne » sur des segments

Le « Pinceau » (`MESH_BRUSH`, voir `meshPaint/README.md`) armé avec un gabarit
**Ligne** agit sur des **arêtes**. Ce module couvre deux choses :

1. les **segments des lignes et des bandes** (annotations POLYLINE / STRIP)
   comme cibles du pinceau, en 2D et en 3D ;
2. en 2D, les **mêmes options que le pinceau 3D** : portée des arêtes et
   « Créer une annotation ».

## Options (aide au dessin, état `mapEditor` partagé 2D / 3D)

| Option                   | État                          | Effet                                                            |
| ------------------------ | ----------------------------- | ---------------------------------------------------------------- |
| « Arêtes peintes »       | `edgeScopeMode`               | un segment / les arêtes continues / toutes les arêtes            |
| « Créer une annotation » | `meshBrushCreateAnnotation`   | décoché (défaut) : **peindre** ; coché : annotation indépendante |
| « Annotation créée »     | `meshBrushEdgeAnnotationType` | Ligne ou Bande, pour une annotation créée                        |

En 2D la carte « Options de peinture » est
`vectorImport/components/SectionVectorBrushOptions` (affichée avec la cible
« Partie » et un gabarit Ligne, ou sur un fond de plan vectoriel).

## Ce que fait un clic

Le survol met en valeur **tout ce que le clic couvre** (portée comprise).

| Cible survolée                           | Peindre (défaut)                                                   | « Créer une annotation »                       |
| ---------------------------------------- | ------------------------------------------------------------------ | ---------------------------------------------- |
| segment d'une **surface** (2D)           | partie reliée à l'hôte (`hostParts`, une par segment de la portée) | ligne(s) indépendante(s) le long des segments  |
| segment d'une **ligne / bande** (2D, 3D) | le segment **prend le gabarit armé**                               | copie indépendante du segment (ou de la ligne) |

- **Peindre une ligne** : si la portée couvre toute la ligne, c'est un
  changement de gabarit. Sinon la ligne est **coupée** aux deux bouts du
  segment (mêmes pièces que « Isoler un segment » : sommets de coupe partagés,
  drapeaux par segment, ouvertures collées et parties peintes répartis, la
  plus longue pièce restante garde l'annotation) et le segment est créé avec
  le gabarit armé. Un arc (S-C-S) est toujours pris entier.
- **Jamais vers le gabarit que la ligne porte déjà** : une telle ligne n'est
  pas survolée (ni doublon, ni conversion sur elle-même).
- **Créer une annotation** : points propres (copie des positions), calque et
  altitude (`offsetZ`) de la source. Rien n'est créé là où une annotation du
  gabarit existe déjà (`meshPaint/services/findSamePlace2dAnnotationService`,
  toaster). Des segments bout à bout donnent **une** ligne (un contour entier :
  une ligne fermée).
- **Une transaction par clic** : toutes les lignes (découpe, création,
  relations de nomenclature, ré-hébergement des ouvertures) sont construites
  en mémoire puis écrites dans une seule transaction Dexie, un seul pas
  d'undo, un seul `triggerAnnotationsUpdate`.

En 2D il n'y a pas de peinture `db.meshPaints` : « peindre » y est la partie
reliée (surface) ou le changement de gabarit (ligne).

## 3D

`services/createLineSegmentPicker3d` (appelé par
`meshPaint/hooks/useMeshBrushPointerHandlers`, mode Arête + gabarit Ligne)
vise les lignes **avant** le picker des parties : une POLYLINE plate (fat
line) ou une STRIP sous le curseur donne une cible `LINE_SEGMENT`, le segment
étant retrouvé en plan (`locatePlanPointOnPolyline`). L'aide au curseur lit
« Changer le gabarit » ou « Annotation 2D ».

Un **mur** (POLYLINE avec hauteur) garde les règles du pinceau 3D : ses
arêtes et facettes sont peintes (`db.meshPaints`) ou deviennent une
annotation.

## Fichiers

- `utils/getLineBrushRange` — ce qu'un clic couvre sur une ligne (pur).
- `utils/chainBrushSegments` — segments → lignes à créer (pur).
- `utils/brushLineHosts` — hôtes « ligne » du survol 2D, modèle, portée,
  épaisseur prise en compte au survol (bande, ligne en cm).
- `services/brushLineHostService` — clic sur un segment de ligne / bande.
- `services/createLinesOnHostSegmentsService` — « Créer une annotation » sur
  des segments de surface.
- `services/brushLineRows` — lignes Dexie des annotations indépendantes.
- `services/createLineSegmentPicker3d` — cible 3D.
- Survol / clic 2D : `hostParts/components/HostPartBrushHoverLayer`,
  `hostParts/hooks/useHostPartBrushClick`.
- Tests : `node --test src/Features/segmentBrush/utils/segmentBrush.test.mjs`.

## Limites

- Une ligne qui participe à une soustraction ne peut pas être coupée (refus,
  comme « Isoler un segment ») : peindre la ligne entière reste possible.
- 3D : l'aperçu est tracé à l'altitude du point survolé (ligne plate) ; les
  murs ne sont pas des cibles `LINE_SEGMENT`.
- 2D : la bascule « Partie peinte » (Facette / Arête) ne concerne que les
  vecteurs importés ; sur une annotation, la forme du gabarit décide (Surface
  → zone, Ligne → segment). Un gabarit Surface peint toujours une zone
  reliée.
- Le ré-hébergement des ouvertures collées n'est pas annulable (tables de
  relations hors undo, comme « Isoler un segment »).
