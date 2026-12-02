import test from "node:test";
import assert from "node:assert/strict";

import computeDetectedTemplates from "./computeDetectedTemplates.js";
import buildAutoDetectMessage from "./buildAutoDetectMessage.js";

const startedAt = "2026-12-02T10:00:00.000Z";
const after = "2026-12-02T10:05:00.000Z";
const before = "2026-12-02T09:00:00.000Z";

test("counts the relay annotations of the session per template", () => {
  const result = computeDetectedTemplates({
    listingId: "L1",
    listingName: "EP",
    baseMapId: "B1",
    startedAt,
    templatesById: {
      T1: { id: "T1", label: "EP en dalle", createdAt: before },
      T2: { id: "T2", label: "Trop-plein", createdAt: after, relayJobId: "J" },
    },
    annotations: [
      {
        listingId: "L1",
        baseMapId: "B1",
        annotationTemplateId: "T1",
        relayJobId: "J",
        createdAt: after,
      },
      {
        listingId: "L1",
        baseMapId: "B1",
        annotationTemplateId: "T1",
        relayJobId: "J",
        createdAt: after,
      },
      {
        listingId: "L1",
        baseMapId: "B1",
        annotationTemplateId: "T2",
        relayJobId: "J",
        createdAt: after,
      },
      // drawn by hand
      {
        listingId: "L1",
        baseMapId: "B1",
        annotationTemplateId: "T1",
        createdAt: after,
      },
      // earlier session
      {
        listingId: "L1",
        baseMapId: "B1",
        annotationTemplateId: "T1",
        relayJobId: "I",
        createdAt: before,
      },
      // other base map, deleted
      {
        listingId: "L1",
        baseMapId: "B2",
        annotationTemplateId: "T1",
        relayJobId: "J",
        createdAt: after,
      },
      {
        listingId: "L1",
        baseMapId: "B1",
        annotationTemplateId: "T1",
        relayJobId: "J",
        createdAt: after,
        deletedAt: after,
      },
    ],
  });
  assert.deepEqual(result, [
    {
      listingId: "L1",
      listingName: "EP",
      annotationTemplateId: "T1",
      label: "EP en dalle",
      count: 2,
      isNew: false,
    },
    {
      listingId: "L1",
      listingName: "EP",
      annotationTemplateId: "T2",
      label: "Trop-plein",
      count: 1,
      isNew: true,
    },
  ]);
});

test("builds the detection message and options", () => {
  const both = buildAutoDetectMessage({
    autonomous: true,
    description: " les portes ",
    instructions: "niveau R+1",
  });
  assert.equal(both.autoDetect.currentListing, true);
  assert.equal(both.autoDetect.autonomous, true);
  assert.equal(both.autoDetect.description, "les portes");
  assert.match(both.message, /Détection autonome : les portes/);
  assert.match(both.message, /Précisions de l'utilisateur : niveau R\+1/);

  const listingOnly = buildAutoDetectMessage({ description: "ignored" });
  assert.equal(listingOnly.autoDetect.description, "");
  assert.doesNotMatch(listingOnly.message, /autonome/);
});
