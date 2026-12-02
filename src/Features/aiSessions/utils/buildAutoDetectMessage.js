// Message + `autoDetect` options of a detection turn (POST /bridge/chat/turns)
// — shared by the chat's "Auto" button and the listing's "Détection auto".
//
//   currentListing: detect the listing's templates (the ones sent with the
//     turn: visible ones in the chat, the checked ones in the dialog);
//   autonomous + description: the AI defines the missing templates itself;
//   instructions: free extra guidance appended to the message.
export const AUTO_DETECT_DESCRIPTION_MAX_LENGTH = 4000;
const MESSAGE_MAX_LENGTH = 8000;

export default function buildAutoDetectMessage({
  currentListing = true,
  autonomous = false,
  description = "",
  aiGeometry = false,
  parallelTools = false,
  instructions = "",
} = {}) {
  const options = {
    currentListing: Boolean(currentListing),
    autonomous: Boolean(autonomous),
    description: autonomous
      ? description.trim().slice(0, AUTO_DETECT_DESCRIPTION_MAX_LENGTH)
      : "",
    aiGeometry: Boolean(aiGeometry),
    parallelTools: Boolean(parallelTools),
  };
  const extra = instructions.trim();
  const message = [
    options.currentListing
      ? "Repère les annotations des modèles visibles de la liste courante, en utilisant leurs descriptions et les exemples déjà dessinés, sans doublons."
      : "",
    options.autonomous
      ? // Explicitly asks for the drawings: with "define and create the
        // templates" alone, the model stops once the templates exist.
        `Détection autonome : ${options.description}. Définis les modèles nécessaires dans la liste courante, puis repère et dessine sur le plan toutes les occurrences correspondantes. Ne t'arrête pas après la création des modèles : le résultat attendu, ce sont les annotations dessinées.`
      : "",
    options.currentListing && options.autonomous
      ? "Commence par les modèles existants, puis complète si nécessaire avec de nouveaux modèles dans le groupe IA."
      : "",
    extra ? `Précisions de l'utilisateur : ${extra}` : "",
  ]
    .filter(Boolean)
    .join("\n")
    .slice(0, MESSAGE_MAX_LENGTH);
  return { message, autoDetect: options };
}
