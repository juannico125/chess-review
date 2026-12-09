import { Box, LinearProgress, Typography } from "@mui/material";
import { useAtomValue } from "jotai";
import { cloudSyncAtom } from "@/hooks/useGameDatabase";

/** Aviso mientras se copian a este dispositivo las partidas analizadas en GitHub. */
export default function SyncBanner() {
  const progress = useAtomValue(cloudSyncAtom);
  if (!progress || progress.done >= progress.total) return null;
  return (
    <Box sx={{ p: 1.5, borderRadius: "10px", backgroundColor: "#262522", border: "1px solid #3c3a37" }}>
      <Typography fontWeight={800} fontSize="0.95rem" mb={0.8}>
        Sincronizando tus partidas: {progress.done}/{progress.total}
      </Typography>
      <LinearProgress
        variant="determinate"
        value={(progress.done / progress.total) * 100}
        sx={{ height: 6, borderRadius: 3, backgroundColor: "#3c3a37", "& .MuiLinearProgress-bar": { backgroundColor: "#81b64c" } }}
      />
    </Box>
  );
}
