import { useDispatch } from "react-redux";

import { triggerBusinessObjectsUpdate } from "../businessObjectsSlice";
import { setToaster } from "Features/layout/layoutSlice";

import syncBusinessObjectsTagLinksService from "../services/syncBusinessObjectsTagLinksService";

// "Mettre à jour les liens": applies the tag links of business objects
// (syncBusinessObjectsTagLinksService), triggers the business objects update
// once and toasts the result.
// sync({businessObjectIds, annotationTemplates, hasHoursBudget})
export default function useSyncBusinessObjectsTagLinks() {
  const dispatch = useDispatch();

  async function sync({
    businessObjectIds,
    annotationTemplates,
    hasHoursBudget,
  }) {
    try {
      const { updatedCount, linkedCount } =
        await syncBusinessObjectsTagLinksService({
          businessObjectIds,
          annotationTemplates,
          hasHoursBudget,
        });
      if (updatedCount > 0) dispatch(triggerBusinessObjectsUpdate());
      let message = "Liens déjà à jour";
      if (linkedCount > 0)
        message = `${linkedCount} lien${linkedCount > 1 ? "s" : ""} par gabarit ajouté${
          linkedCount > 1 ? "s" : ""
        } depuis les tags`;
      else if (updatedCount > 0)
        message = "Formules mises à jour depuis les tags";
      dispatch(setToaster({ message }));
    } catch (error) {
      console.error("[businessObjects] sync tag links", error);
      dispatch(
        setToaster({ message: error?.message ?? `${error}`, isError: true })
      );
    }
  }

  return sync;
}
