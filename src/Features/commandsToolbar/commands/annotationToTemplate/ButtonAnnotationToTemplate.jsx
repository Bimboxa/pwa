import { useState } from "react";

import useChangeAnnotationTemplate from "Features/annotations/hooks/useChangeAnnotationTemplate";

import DialogCreateAnnotationTemplate from "Features/annotations/components/DialogCreateAnnotationTemplate";

import db from "App/db/db";
import getAnnotationTemplateDraftFromAnnotation from "Features/annotations/utils/getAnnotationTemplateDraftFromAnnotation";

import CommandButton from "../../components/CommandButton";

// The model file of an OBJECT_3D annotation belongs to the annotation in
// db.files: the template gets its own copy (createEntity stores `file`)
// instead of pointing at a file it does not own.
async function withOwnObject3DFile(draft) {
  const fileName = draft?.object3D?.fileName;
  if (!fileName) return draft;
  const row = await db.files.get(fileName);
  if (!row?.fileArrayBuffer) return draft;
  const file = new File([row.fileArrayBuffer], "object3D.glb", {
    type: "model/gltf-binary",
  });
  return { ...draft, object3D: { ...draft.object3D, file } };
}

// Toolbar button of « Annotation → Modèle » (commandsToolbar) + its dialog.
// The source annotation is frozen at click time: the dialog and the final
// re-templating keep working on it even if the selection changes meanwhile.
export default function ButtonAnnotationToTemplate({
  command,
  ctx,
  state,
  hotkeyLabel,
}) {
  // data

  const changeAnnotationTemplate = useChangeAnnotationTemplate();

  // state

  const [session, setSession] = useState(null);

  // handlers

  async function handleOpen() {
    const annotation = ctx.selectedAnnotation;
    const draft = getAnnotationTemplateDraftFromAnnotation(annotation);
    if (!draft) return;
    const listingId = annotation.listingId ?? ctx.selectedListingId;
    if (!listingId) return;
    setSession({
      annotation,
      listingId,
      templateDefaults: await withOwnObject3DFile(draft),
    });
  }

  async function handleCreated(template) {
    if (!template?.id || !session?.annotation) return;
    // the stored row: file fields are reduced to their db.files reference
    const stored = await db.annotationTemplates.get(template.id);
    await changeAnnotationTemplate(session.annotation, stored ?? template);
  }

  // render

  return (
    <>
      <CommandButton
        commandKey={command.key}
        label={command.label}
        Icon={command.Icon}
        hotkeyLabel={hotkeyLabel}
        state={{ ...state, active: Boolean(session) }}
        onClick={handleOpen}
      />
      {session && (
        <DialogCreateAnnotationTemplate
          open
          onClose={() => setSession(null)}
          listingId={session.listingId}
          templateDefaults={session.templateDefaults}
          onCreated={handleCreated}
        />
      )}
    </>
  );
}
