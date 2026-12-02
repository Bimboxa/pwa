import { useState } from "react";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  FormControlLabel,
  Stack,
  TextField,
  Typography,
} from "@mui/material";

import buildAutoDetectMessage from "Features/aiSessions/utils/buildAutoDetectMessage";

export default function ChatAutoButton({
  send,
  disabled,
  hasVisibleTemplates,
  hasPdfSource = false,
}) {
  const [open, setOpen] = useState(false);
  const [currentListing, setCurrentListing] = useState(true);
  const [autonomous, setAutonomous] = useState(false);
  const [description, setDescription] = useState("");
  const [aiGeometry, setAiGeometry] = useState(false);
  const [parallelTools, setParallelTools] = useState(false);
  // « Contenu du PDF » : copie fidèle du PDF source par le relais, sans
  // modèle IA ; exclusive des autres options (elles sont ignorées).
  const [pdfContent, setPdfContent] = useState(false);
  const valid = pdfContent
    ? hasPdfSource
    : (currentListing || autonomous) &&
      (!currentListing || hasVisibleTemplates) &&
      (!autonomous || Boolean(description.trim()));

  function launch() {
    if (disabled || !valid) return;
    if (pdfContent) {
      setOpen(false);
      send(
        "Importe le contenu du PDF tel quel (vecteurs, images, textes) dans la liste courante, sans interprétation.",
        {
          autoDetect: {
            currentListing: false,
            autonomous: false,
            description: "",
            aiGeometry: false,
            parallelTools: false,
            pdfContent: true,
          },
        }
      );
      return;
    }
    const { message, autoDetect: options } = buildAutoDetectMessage({
      currentListing,
      autonomous,
      description,
      aiGeometry,
      parallelTools,
    });
    setOpen(false);
    send(message, { autoDetect: options });
  }

  return (
    <>
      <Button
        size="small"
        variant="outlined"
        color="inherit"
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        Auto
      </Button>
      {open && (
        <Box
          role="region"
          aria-label="Détection automatique"
          onDrop={(e) => e.stopPropagation()}
          sx={{
            position: "absolute",
            inset: 0,
            zIndex: 5,
            bgcolor: "background.default",
            display: "flex",
            flexDirection: "column",
            minHeight: 0,
          }}
        >
          <Box
            sx={{ p: 1.5, borderBottom: "1px solid", borderColor: "divider" }}
          >
            <Button size="small" color="inherit" onClick={() => setOpen(false)}>
              Retour à la discussion
            </Button>
            <Typography variant="h6" sx={{ mt: 1 }}>
              Détection automatique
            </Typography>
          </Box>
          <Stack spacing={2} sx={{ p: 2, flex: 1, overflowY: "auto" }}>
            <Box>
              <FormControlLabel
                control={
                  <Checkbox
                    checked={currentListing}
                    disabled={pdfContent}
                    onChange={(e) => setCurrentListing(e.target.checked)}
                  />
                }
                label="Détection auto à partir de la liste en cours"
              />
              <Typography variant="body2" color="text.secondary">
                Repérer les gabarits visibles de la liste courante, avec leurs
                descriptions et les annotations déjà dessinées comme exemples.
              </Typography>
            </Box>
            <Box>
              <FormControlLabel
                control={
                  <Checkbox
                    checked={autonomous}
                    disabled={pdfContent}
                    onChange={(e) => setAutonomous(e.target.checked)}
                  />
                }
                label="Détection autonome"
              />
              <Typography variant="body2" color="text.secondary">
                L’IA choisit les types d’annotations et définit les nouveaux
                gabarits à partir de votre description. Ils seront créés dans la
                liste courante.
              </Typography>
            </Box>
            <Box>
              <FormControlLabel
                control={
                  <Checkbox
                    checked={aiGeometry}
                    disabled={pdfContent}
                    onChange={(e) => setAiGeometry(e.target.checked)}
                  />
                }
                label="Calcul géométrique IA"
              />
              <Typography variant="body2" color="text.secondary">
                Aucun outil local de calcul géométrique (Python) n’est utilisé :
                le modèle lit le PDF et calcule lui-même axes, épaisseurs et
                jonctions (Code Interpreter OpenAI). Sur un fond image sans PDF,
                analyse visuelle uniquement. Permet de comparer coût et qualité
                avec les outils locaux.
              </Typography>
            </Box>
            <Box>
              <FormControlLabel
                control={
                  <Checkbox
                    checked={parallelTools}
                    disabled={pdfContent}
                    onChange={(e) => setParallelTools(e.target.checked)}
                  />
                }
                label="Parallélisme"
              />
              <Typography variant="body2" color="text.secondary">
                Le modèle peut demander plusieurs outils dans une même réponse
                (analyses indépendantes, dessins). Décoché : un outil par appel
                au modèle, exécutés l’un après l’autre.
              </Typography>
            </Box>
            <Box>
              <FormControlLabel
                control={
                  <Checkbox
                    checked={pdfContent}
                    onChange={(e) => setPdfContent(e.target.checked)}
                  />
                }
                label="Contenu du PDF (vecteurs, images, textes)"
              />
              <Typography variant="body2" color="text.secondary">
                Copie fidèle du PDF source dans la liste courante, sans
                interprétation : un gabarit par style de trait, de surface,
                d’image et de texte, dans le groupe « Import PDF ». Aucun appel
                au modèle IA ; les autres options sont ignorées.
              </Typography>
            </Box>
            {pdfContent && !hasPdfSource && (
              <Alert severity="warning">
                Ce fond de plan n’a pas été créé depuis une page PDF : il n’y a
                pas de contenu PDF à copier.
              </Alert>
            )}
            {!pdfContent && autonomous && (
              <TextField
                label="Que faut-il repérer ?"
                multiline
                minRows={4}
                fullWidth
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                inputProps={{ maxLength: 4000 }}
                placeholder="Exemple : repérer les portes, les fenêtres et les poteaux…"
              />
            )}
            {!pdfContent && currentListing && autonomous && (
              <Alert severity="info">
                L’IA commence par les gabarits de la liste, puis peut en créer de
                nouveaux dans le groupe « IA ».
              </Alert>
            )}
            {!pdfContent && currentListing && !hasVisibleTemplates && (
              <Alert severity="warning">
                Cette liste ne contient aucun gabarit visible. Choisissez la
                détection autonome seule ou ajoutez des gabarits.
              </Alert>
            )}
            <Typography variant="caption" color="text.secondary">
              Le plan sera envoyé pour cette détection. Le PDF source est
              utilisé en priorité, sinon l’image du fond.
            </Typography>
          </Stack>
          <Box
            sx={{
              p: 1.5,
              display: "flex",
              justifyContent: "flex-end",
              borderTop: "1px solid",
              borderColor: "divider",
            }}
          >
            <Button
              variant="contained"
              disabled={disabled || !valid}
              onClick={launch}
            >
              {pdfContent
                ? "Importer le contenu du PDF"
                : "Lancer la détection"}
            </Button>
          </Box>
        </Box>
      )}
    </>
  );
}
