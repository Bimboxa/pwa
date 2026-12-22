import test from "node:test";
import assert from "node:assert/strict";

import {
  DEFAULT_TEMPLATE_VIEW3D,
  getBusinessObjectTemplateFormula,
  getDefaultTemplateView3d,
  getTemplateView3d,
  getTemplateViews3dByTemplateId,
  isLinearQtyFormula,
  resolveAnnotationView3d,
  isDefaultTemplateView3d,
  normalizeTemplateView3d,
  removeTemplateView3d,
  setTemplateView3dForTemplate,
} from "./templateView3d.js";

test("normalizeTemplateView3d coerces booleans and refuses an empty view", () => {
  assert.deepEqual(normalizeTemplateView3d(null), DEFAULT_TEMPLATE_VIEW3D);
  assert.deepEqual(
    normalizeTemplateView3d({ surface: 0, topEdge: 1, bottomEdge: "" }),
    { surface: false, topEdge: true, bottomEdge: false, outline: false }
  );
  assert.deepEqual(
    normalizeTemplateView3d({ surface: false, outline: false }),
    DEFAULT_TEMPLATE_VIEW3D
  );
});

test("isDefaultTemplateView3d", () => {
  assert.equal(isDefaultTemplateView3d(undefined), true);
  assert.equal(isDefaultTemplateView3d({ surface: true }), true);
  assert.equal(
    isDefaultTemplateView3d({ surface: true, topEdge: true }),
    false
  );
  assert.equal(isDefaultTemplateView3d({ outline: true }), false);
});

test("getTemplateViews3dByTemplateId keeps every stored view", () => {
  assert.equal(getTemplateViews3dByTemplateId(null), null);
  assert.equal(getTemplateViews3dByTemplateId({ templateViews3d: [] }), null);
  assert.equal(
    getTemplateViews3dByTemplateId({
      templateViews3d: [{ annotationTemplateId: "t1" }],
    }),
    null
  );
  // a stored surface view is an explicit choice (it overrides a linear default)
  assert.deepEqual(
    getTemplateViews3dByTemplateId({
      templateViews3d: [{ annotationTemplateId: "t1", surface: true }],
    }),
    { t1: DEFAULT_TEMPLATE_VIEW3D }
  );
  assert.deepEqual(
    getTemplateViews3dByTemplateId({
      templateViews3d: [
        { annotationTemplateId: "t1", surface: false, bottomEdge: true },
        { annotationTemplateId: null, outline: true },
        "junk",
      ],
    }),
    {
      t1: { surface: false, topEdge: false, bottomEdge: true, outline: false },
      "": { surface: false, topEdge: false, bottomEdge: false, outline: true },
    }
  );
});

test("getTemplateView3d applies the defaults", () => {
  const object = {
    templateViews3d: [{ annotationTemplateId: "t1", topEdge: true }],
  };
  assert.deepEqual(getTemplateView3d(object, "t1"), {
    surface: false,
    topEdge: true,
    bottomEdge: false,
    outline: false,
  });
  assert.deepEqual(getTemplateView3d(object, "t2"), DEFAULT_TEMPLATE_VIEW3D);
  assert.deepEqual(getTemplateView3d(null, "t1"), DEFAULT_TEMPLATE_VIEW3D);
});

test("setTemplateView3dForTemplate replaces, and drops a default view", () => {
  const initial = [
    { annotationTemplateId: "t1", surface: false, topEdge: true },
  ];
  assert.deepEqual(
    setTemplateView3dForTemplate(initial, "t2", {
      surface: true,
      bottomEdge: true,
    }),
    [
      ...initial,
      {
        annotationTemplateId: "t2",
        surface: true,
        topEdge: false,
        bottomEdge: true,
        outline: false,
      },
    ]
  );
  assert.deepEqual(
    setTemplateView3dForTemplate(initial, "t1", { surface: true }),
    []
  );
  assert.deepEqual(
    setTemplateView3dForTemplate(undefined, null, { outline: true }),
    [
      {
        annotationTemplateId: null,
        surface: false,
        topEdge: false,
        bottomEdge: false,
        outline: true,
      },
    ]
  );
  assert.deepEqual(removeTemplateView3d(initial, "t1"), []);
  assert.deepEqual(removeTemplateView3d(initial, "t9"), initial);
});

const LINE_VIEW = {
  surface: false,
  topEdge: false,
  bottomEdge: true,
  outline: false,
};
const OUTLINE_VIEW = {
  surface: false,
  topEdge: false,
  bottomEdge: false,
  outline: true,
};

test("isLinearQtyFormula: L without any surface variable", () => {
  assert.equal(isLinearQtyFormula("L"), true);
  assert.equal(isLinearQtyFormula("l * 1,1 + U"), true);
  assert.equal(isLinearQtyFormula("S"), false);
  assert.equal(isLinearQtyFormula("L * H"), false);
  assert.equal(isLinearQtyFormula("L + S_VPP"), false);
  assert.equal(isLinearQtyFormula("U"), false);
  assert.equal(isLinearQtyFormula("100"), false);
  assert.equal(isLinearQtyFormula(null), false);
});

test("getDefaultTemplateView3d follows the quantity", () => {
  assert.deepEqual(
    getDefaultTemplateView3d({ formula: "L", annotationType: "POLYLINE" }),
    LINE_VIEW
  );
  assert.deepEqual(
    getDefaultTemplateView3d({ formula: "L", annotationType: "STRIP" }),
    LINE_VIEW
  );
  assert.deepEqual(
    getDefaultTemplateView3d({ formula: "L", annotationType: "POLYGON" }),
    OUTLINE_VIEW
  );
  assert.deepEqual(
    getDefaultTemplateView3d({ formula: "S", annotationType: "POLYLINE" }),
    DEFAULT_TEMPLATE_VIEW3D
  );
  assert.deepEqual(
    getDefaultTemplateView3d({ formula: "L", annotationType: "POINT" }),
    DEFAULT_TEMPLATE_VIEW3D
  );
});

test("resolveAnnotationView3d: stored view, else the formula default", () => {
  const wall = { id: "a1", type: "POLYLINE", annotationTemplateId: "t1" };
  // unit-deduced formula
  assert.equal(getBusinessObjectTemplateFormula({ unit: "ml" }, "t1"), "L");
  assert.deepEqual(resolveAnnotationView3d({ unit: "ml" }, wall), LINE_VIEW);
  assert.deepEqual(
    resolveAnnotationView3d({ unit: "m²" }, wall),
    DEFAULT_TEMPLATE_VIEW3D
  );
  // custom formula of the template
  const object = {
    unit: "m²",
    qtyFormulas: [{ annotationTemplateId: "t1", formula: "L * 2" }],
  };
  assert.deepEqual(resolveAnnotationView3d(object, wall), LINE_VIEW);
  assert.deepEqual(
    resolveAnnotationView3d(object, { ...wall, annotationTemplateId: "t2" }),
    DEFAULT_TEMPLATE_VIEW3D
  );
  // a stored view wins, the plain surface included
  assert.deepEqual(
    resolveAnnotationView3d(
      {
        ...object,
        templateViews3d: [{ annotationTemplateId: "t1", surface: true }],
      },
      wall
    ),
    DEFAULT_TEMPLATE_VIEW3D
  );
});

test("setTemplateView3dForTemplate compares with the given default", () => {
  assert.deepEqual(
    setTemplateView3dForTemplate([], "t1", { surface: true }, LINE_VIEW),
    [{ annotationTemplateId: "t1", ...DEFAULT_TEMPLATE_VIEW3D }]
  );
  assert.deepEqual(
    setTemplateView3dForTemplate(
      [{ annotationTemplateId: "t1", surface: true }],
      "t1",
      { bottomEdge: true },
      LINE_VIEW
    ),
    []
  );
});
