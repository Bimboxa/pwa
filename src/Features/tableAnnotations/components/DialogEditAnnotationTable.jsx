import { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";

import { setEditedTableAnnotationId } from "../tableAnnotationsSlice";
import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";

import db from "App/db/db";

import DialogEditTable from "./DialogEditTable";

// strings

const titleS = "Modifier le tableau";

// App-level outlet of the table editor for a TABLE annotation: opened by
// `tableAnnotations.editedAnnotationId` (double-click on the table in the
// map editor, « Modifier le tableau » in the properties panel). Mounted once
// (MainAppLayout), outside the map editor tree.
export default function DialogEditAnnotationTable() {
  const dispatch = useDispatch();

  // data

  const annotationId = useSelector(
    (s) => s.tableAnnotations.editedAnnotationId
  );

  // state

  // { id, table } of the row being edited, read once at opening.
  const [edited, setEdited] = useState(null);

  useEffect(() => {
    if (!annotationId) {
      setEdited(null);
      return;
    }
    let cancelled = false;
    (async () => {
      const row = await db.annotations.get(annotationId);
      if (cancelled) return;
      if (!row) {
        dispatch(setEditedTableAnnotationId(null));
        return;
      }
      setEdited({ id: row.id, table: row.table });
    })();
    return () => {
      cancelled = true;
    };
  }, [annotationId]);

  // handlers

  function handleClose() {
    dispatch(setEditedTableAnnotationId(null));
  }

  async function handleSave(table) {
    try {
      await db.annotations.update(edited.id, { table });
      dispatch(triggerAnnotationsUpdate());
    } catch (err) {
      console.error("[DialogEditAnnotationTable] save failed", err);
    }
    handleClose();
  }

  // render

  if (!edited || edited.id !== annotationId) return null;

  return (
    <DialogEditTable
      open
      title={titleS}
      table={edited.table}
      onClose={handleClose}
      onSave={handleSave}
    />
  );
}
