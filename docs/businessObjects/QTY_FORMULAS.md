# Quantity formulas of a business object

A business object gets its quantity from the annotations linked to it. For
each annotation template feeding the object, the « Quantités » tab shows a
card (`CardBusinessObjectTemplateQty`) with an editable **formula**.

- The formula is evaluated **per annotation**, then the results are summed.
- A formula with no variable (e.g. `100`) is a quantity entered by hand for
  the whole template: counted once, whatever the number of annotations.
- Without a custom formula, the default one is deduced from the unit of the
  object: `S` (m²), `L` (ml) or `U` (unit).

Code: `src/Features/businessObjects/utils/qtyFormula.js` (parser, variables),
`accumulateAnnotationQties.js` (rollup), `getBusinessObjectQtyValue.js`.

## Where the formulas are shown

- **Quantités module** — « Quantités » tab of the object properties
  (`PanelBusinessObjectProperties`): editable.
- **Viewer module** — selecting a row of the popper's « Quantités » side
  opens a read-only recap (`PanelBusinessObjectQtyRecap`): quantity summary,
  then per linked template the formula applied (custom or default), and the
  total of each variable it uses.

## Syntax

Numbers (decimal `.` or `,`), variables (case-insensitive), `+ - * /`,
parentheses, unary minus.

| Variable | Meaning                                   | Unit | Source                                    |
| -------- | ----------------------------------------- | ---- | ----------------------------------------- |
| `S`      | Net surface                               | m²   | `qties.surfaceDeveloped ?? qties.surface` |
| `S_VPP`  | Gross surface, « vide pour plein »        | m²   | `qties.surfaceVpp`, else `S`              |
| `L`      | Length                                    | ml   | `qties.lengthDeveloped ?? qties.length`   |
| `U`      | Unit count (1, or the annotation's count) | u    | `qties.count ?? 1`                        |
| `C`      | Layout length (« calepinage »)            | ml   | `qties.layoutLength`                      |
| `H`      | Height of the annotation                  | m    | `annotation.height`                       |

Examples: `S * 1.1`, `L * 2,5 + U`, `U * H`, `S_VPP`, `S_VPP - S`.

## S_VPP — surface « vide pour plein »

« Vide pour plein » (VPP) is a quantity-surveying convention: the surface is
measured **as if the voids were full**. The openings are not deducted. It is
the usual way to count works whose cost does not really drop with the voids
(render, paint, scaffolding, facade cladding…), where the time spent on the
reveals makes up for the surface not covered.

`S_VPP` is therefore the surface of the annotation **before any deduction**,
while `S` is the net surface, the one displayed everywhere else in the app.

`S_VPP - S` = the surface of the voids of the annotation.

### What S_VPP does not deduct

| Void                                                                                                                   | `S`      | `S_VPP` |
| ---------------------------------------------------------------------------------------------------------------------- | -------- | ------- |
| Holes drawn in a surface (`annotation.cuts`, incl. the openings of a DISC)                                             | deducted | kept    |
| Subtractions (`subtractionTargets`: « Soustraire », « Soustraire au contact »), on the same base map or on another one | deducted | kept    |
| Openings glued on a wall (`relAnnotationOpenings`: doors, windows)                                                     | deducted | kept    |
| Pieces deleted after a surface cut (`surfaceCuts` of kind `REMOVE`)                                                    | deducted | kept    |

Like `S`, `S_VPP` is the **developed** surface when there is one (sloped
surface, wall = length × height, extruded prism…).

### Examples

- A facade drawn as a wall line, 10 m long × 3 m high, with two windows of
  1.2 m × 1.3 m subtracted from it:
  `S` = 30 − 2 × 1.56 = **26.88 m²**, `S_VPP` = **30 m²**.
- A slab of 50 m² with a 4 m² hopper drawn as a hole:
  `S` = **46 m²**, `S_VPP` = **50 m²**.
- A surface cut in three coplanar pieces whose middle one was deleted: `S`
  counts the two remaining pieces, `S_VPP` counts the three.

### Limits

- **Mesh 3D annotations** (`isMesh3d`): the faces removed from a mesh are no
  longer stored, so `S_VPP` = `S` (the remaining surface).
- **Annotations on a calibrated photo plan** and **block instances**: no
  gross surface is computed, `S_VPP` = `S`.
- An annotation whose quantities are disabled counts for 0, like `S`.
- `S_VPP` ignores the voids, not the outline: reshaping the contour of the
  annotation itself changes both `S` and `S_VPP`.

### How it is computed

`qties.surfaceVpp` is set by `getAnnotationQties`
(`src/Features/annotations/utils/getAnnotationQties.js`, `withSurfaceVpp`):

1. the quantities are computed a second time with `cuts: []` when the
   annotation has holes (this also drops the `_subtractionHoles` of a flat
   polygon, which are injected as cuts);
2. it is read **before** the `surfaceCuts` `REMOVE` deduction;
3. the read-time deductions applied afterwards by `useAnnotationsV2`
   (subtraction targets, glued openings) only rewrite `surface` /
   `surfaceDeveloped` and spread the rest of `qties`, so `surfaceVpp` goes
   through untouched.

Any new deduction added to the quantities must follow the same rule: change
`surface` / `surfaceDeveloped`, never `surfaceVpp`.
