import {
  Avatar,
  Box,
  Button,
  Chip,
  Grid2 as Grid,
  IconButton,
  Paper,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { Icon } from "@iconify/react";
import { useCallback, useMemo, useState } from "react";
import LoadGameButton from "@/sections/loadGame/loadGameButton";
import { useGameDatabase } from "@/hooks/useGameDatabase";
import { useRouter } from "next/router";
import { PageTitle } from "@/components/pageTitle";
import SyncBanner from "@/sections/cloud/SyncBanner";
import { Game } from "@/types/game";

const ACCURACY_COLOR = (acc: number) =>
  acc >= 85 ? "#81b64c" : acc >= 70 ? "#95b776" : acc >= 55 ? "#f7c631" : "#fa412d";

const resultLabel = (result?: string) => {
  switch (result) {
    case "1-0":
      return { text: "1-0", color: "#ffffff", bg: "#5d5b57" };
    case "0-1":
      return { text: "0-1", color: "#ffffff", bg: "#1f1e1c" };
    case "1/2-1/2":
      return { text: "½-½", color: "#ffffff", bg: "#7a7875" };
    default:
      return { text: "*", color: "#bababa", bg: "#3c3a37" };
  }
};

const formatDate = (game: Game) => {
  if (game.savedAt) {
    return new Date(game.savedAt).toLocaleDateString(undefined, {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  }
  return game.date?.replace(/\./g, "-") ?? "";
};

const movesCount = (pgn: string) => {
  // Sin encabezados ni comentarios (Chess.com trae los relojes como {[%clk 0:09:58]})
  const moves = pgn
    .replace(/^\s*\[[^\]]*\]\s*$/gm, "")
    .replace(/\{[^}]*\}/g, " ")
    .replace(/\([^)]*\)/g, " ");
  const m = moves.match(/(?:^|\s)(\d+)\.(?!\.)/g);
  return m ? m.length : 0;
};

function PlayerLine({
  name,
  rating,
  color,
  accuracy,
}: {
  name: string;
  rating?: number;
  color: "white" | "black";
  accuracy?: number;
}) {
  return (
    <Stack direction="row" alignItems="center" spacing={1} minWidth={0}>
      <Box
        sx={{
          width: 12,
          height: 12,
          borderRadius: "3px",
          flexShrink: 0,
          backgroundColor: color === "white" ? "#ffffff" : "#1f1e1c",
          border: "1px solid #6b6966",
        }}
      />
      <Typography
        noWrap
        fontWeight={700}
        sx={{ minWidth: 0, flex: 1 }}
        title={name}
      >
        {name}
        {rating ? (
          <Typography component="span" color="text.secondary" ml={0.5}>
            ({rating})
          </Typography>
        ) : null}
      </Typography>
      {accuracy !== undefined && (
        <Box
          sx={{
            px: 0.8,
            py: 0.1,
            borderRadius: "4px",
            fontWeight: 800,
            fontSize: "0.85rem",
            color: color === "white" ? "#1f1e1c" : "#ffffff",
            backgroundColor: color === "white" ? "#f0f0f0" : "#1f1e1c",
            borderBottom: `3px solid ${ACCURACY_COLOR(accuracy)}`,
          }}
        >
          {accuracy.toFixed(1)}
        </Box>
      )}
    </Stack>
  );
}

export default function GameHistory() {
  const { games, deleteGame } = useGameDatabase(true);
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const sortedGames = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...games]
      .filter(
        (g) =>
          !q ||
          g.white.name?.toLowerCase().includes(q) ||
          g.black.name?.toLowerCase().includes(q)
      )
      .sort((a, b) => (b.savedAt ?? b.id) - (a.savedAt ?? a.id));
  }, [games, search]);

  const handleOpen = useCallback(
    (id: number) => router.push({ pathname: "/", query: { gameId: id } }),
    [router]
  );

  const handleCopy = useCallback(async (game: Game) => {
    await navigator.clipboard?.writeText?.(game.pgn);
    setCopiedId(game.id);
    setTimeout(() => setCopiedId(null), 1500);
  }, []);

  const handleDelete = useCallback(
    async (game: Game) => {
      if (
        window.confirm(
          `¿Borrar ${game.white.name} vs ${game.black.name} del historial?`
        )
      ) {
        await deleteGame(game.id);
      }
    },
    [deleteGame]
  );

  return (
    <Grid
      container
      justifyContent="center"
      alignItems="flex-start"
      marginTop={{ xs: 2, md: 5 }}
      paddingX={{ xs: 0.5, sm: 2 }}
    >
      <PageTitle title="Historial de partidas" />

      <Box width="100%" maxWidth={760}>
        <Stack
          direction="row"
          alignItems="center"
          justifyContent="space-between"
          flexWrap="wrap"
          gap={2}
          mb={2}
        >
          <Box>
            <Typography variant="h5" fontWeight={900}>
              Historial
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {games.length} partida{games.length !== 1 && "s"} guardada
              {games.length !== 1 && "s"} en este dispositivo
            </Typography>
          </Box>
          <LoadGameButton />
        </Stack>

        <Box mb={2}>
          <SyncBanner />
        </Box>
        {games.length > 3 && (
          <TextField
            fullWidth
            size="small"
            placeholder="Buscar por jugador…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            sx={{ mb: 2 }}
          />
        )}

        {sortedGames.length === 0 ? (
          <Paper
            variant="outlined"
            sx={{ p: 4, textAlign: "center", borderRadius: 2 }}
          >
            <Icon icon="streamline:chess-pawn" width="40px" />
            <Typography mt={1} fontWeight={700}>
              {games.length === 0
                ? "Aún no hay partidas"
                : "Ninguna partida coincide"}
            </Typography>
            {games.length === 0 && (
              <Typography variant="body2" color="text.secondary" mt={0.5}>
                Cada partida que analices se guarda aquí automáticamente.
              </Typography>
            )}
            {games.length === 0 && (
              <Button
                variant="contained"
                sx={{ mt: 2 }}
                onClick={() => router.push("/")}
              >
                Analizar una partida
              </Button>
            )}
          </Paper>
        ) : (
          <Stack spacing={1.2}>
            {sortedGames.map((game) => {
              const res = resultLabel(game.result);
              const acc = game.eval?.accuracy;
              const elo = game.eval?.estimatedElo;
              return (
                <Paper
                  key={game.id}
                  onClick={() => handleOpen(game.id)}
                  sx={{
                    p: 1.5,
                    borderRadius: 2,
                    cursor: "pointer",
                    backgroundColor: "#262522",
                    border: "1px solid #3c3a37",
                    transition: "background-color .15s",
                    "&:hover": { backgroundColor: "#2f2d2a" },
                  }}
                >
                  <Stack direction="row" spacing={1.5} alignItems="center">
                    <Avatar
                      variant="rounded"
                      sx={{
                        width: 44,
                        height: 44,
                        backgroundColor: res.bg,
                        color: res.color,
                        fontWeight: 900,
                        fontSize: "0.95rem",
                      }}
                    >
                      {res.text}
                    </Avatar>

                    <Stack flex={1} minWidth={0} spacing={0.4}>
                      <PlayerLine
                        name={game.white.name}
                        rating={game.white.rating}
                        color="white"
                        accuracy={acc?.white}
                      />
                      <PlayerLine
                        name={game.black.name}
                        rating={game.black.rating}
                        color="black"
                        accuracy={acc?.black}
                      />
                      <Stack
                        direction="row"
                        spacing={1}
                        alignItems="center"
                        flexWrap="wrap"
                        useFlexGap
                      >
                        <Typography variant="caption" color="text.secondary">
                          {formatDate(game)}
                          {movesCount(game.pgn)
                            ? ` · ${movesCount(game.pgn)} jugadas`
                            : ""}
                          {game.site ? ` · ${game.site}` : ""}
                          {elo
                            ? ` · Rendimiento ${Math.round(elo.white)} / ${Math.round(elo.black)}`
                            : ""}
                        </Typography>
                        {!game.eval && (
                          <Chip
                            label="Sin analizar"
                            size="small"
                            sx={{ height: 18, fontSize: "0.7rem" }}
                          />
                        )}
                      </Stack>
                    </Stack>

                    <Stack
                      direction={{ xs: "column", sm: "row" }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Tooltip title={copiedId === game.id ? "¡Copiado!" : "Copiar PGN"}>
                        <IconButton
                          size="small"
                          aria-label="Copiar PGN"
                          onClick={() => handleCopy(game)}
                        >
                          <Icon
                            icon={
                              copiedId === game.id
                                ? "ri:check-line"
                                : "ri:clipboard-line"
                            }
                            width="20px"
                          />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Borrar">
                        <IconButton
                          size="small"
                          aria-label="Borrar"
                          onClick={() => handleDelete(game)}
                        >
                          <Icon
                            icon="mdi:delete-outline"
                            color="#fa412d"
                            width="20px"
                          />
                        </IconButton>
                      </Tooltip>
                    </Stack>
                  </Stack>
                </Paper>
              );
            })}
          </Stack>
        )}
      </Box>
    </Grid>
  );
}
