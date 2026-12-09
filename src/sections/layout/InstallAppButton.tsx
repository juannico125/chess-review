import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Stack,
  Typography,
} from "@mui/material";
import { Icon } from "@iconify/react";
import { useEffect, useState } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const isStandalone = () =>
  typeof window !== "undefined" &&
  (window.matchMedia?.("(display-mode: standalone)").matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true);

const isIos = () =>
  typeof navigator !== "undefined" &&
  (/iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

/**
 * Botón "Instalar app": en Android/Chrome/Edge abre el instalador nativo;
 * en iPhone/iPad (Safari no lo permite) muestra cómo agregarla a inicio.
 */
export default function InstallAppButton() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(
    null
  );
  const [showHelp, setShowHelp] = useState(false);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (isStandalone()) return;
    if (isIos()) setVisible(true);

    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
      setVisible(true);
    };
    const onInstalled = () => {
      setVisible(false);
      setDeferred(null);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const handleClick = async () => {
    if (deferred) {
      await deferred.prompt();
      const { outcome } = await deferred.userChoice;
      if (outcome === "accepted") setVisible(false);
      setDeferred(null);
    } else {
      setShowHelp(true);
    }
  };

  if (!visible) return null;

  return (
    <>
      <Button
        onClick={handleClick}
        variant="contained"
        size="small"
        startIcon={<Icon icon="ri:download-2-line" />}
        sx={{
          mr: 1,
          py: 0.3,
          px: { xs: 1, sm: 1.5 },
          minWidth: 0,
          fontSize: { xs: "0.8rem", sm: "0.875rem" },
          boxShadow: "0 3px 0 0 #45753c",
          "& .MuiButton-startIcon": { mr: { xs: 0.5, sm: 1 } },
        }}
      >
        Instalar
      </Button>

      <Dialog open={showHelp} onClose={() => setShowHelp(false)} maxWidth="xs">
        <DialogTitle sx={{ fontWeight: 900, pr: 6 }}>
          Instala la app en tu iPhone
          <IconButton
            onClick={() => setShowHelp(false)}
            sx={{ position: "absolute", right: 8, top: 8 }}
            aria-label="Cerrar"
          >
            <Icon icon="mdi:close" />
          </IconButton>
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2}>
            {[
              {
                icon: "ri:safari-line",
                text: "Abre esta página en Safari.",
              },
              {
                icon: "ri:share-box-line",
                text: "Toca el botón Compartir (el cuadrito con la flecha hacia arriba).",
              },
              {
                icon: "ri:add-box-line",
                text: "Elige «Agregar a inicio» y luego «Agregar».",
              },
            ].map((step, i) => (
              <Stack key={i} direction="row" spacing={1.5} alignItems="center">
                <Box
                  sx={{
                    width: 36,
                    height: 36,
                    borderRadius: "50%",
                    backgroundColor: "#81b64c",
                    color: "white",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  <Icon icon={step.icon} width="20px" />
                </Box>
                <Typography>{step.text}</Typography>
              </Stack>
            ))}
            <Typography variant="body2" color="text.secondary">
              Quedará como una app en tu pantalla de inicio, a pantalla
              completa y con tu historial de partidas.
            </Typography>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ m: 1 }}>
          <Button variant="contained" onClick={() => setShowHelp(false)}>
            Entendido
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
