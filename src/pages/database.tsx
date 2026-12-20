import {
  Box,
  Button,
  Chip,
  Grid2 as Grid,
  IconButton,
  Menu,
  MenuItem,
  Paper,
  Stack,
  TextField,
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
import { getStoredChessComUser } from "@/lib/cloudGames";

const ACCURACY_COLOR = (acc: number) =>
  acc >= 85 ? "#81b64c" : acc >= 70 ? "#95b776" : acc >= 55 ? "#f7c631" : "#fa412d";

type Outcome = "win" | "loss" | "draw" | "unknown";

const OUTCOME_STYLE: Record<Outcome, { color: string; icon: string }> = {
  win: { color: "#81b64c", icon: "mdi:plus" },
  loss: { color: "#e02828", icon: "mdi:minus" },
  draw: { color: "#8b8987", icon: "mdi:equal" },
  unknown: { color: "#5d5b57", icon: "mdi:help" },
};

/** Ganador de la partida: "w", "b", "draw" o undefined si no terminó. */
const winnerOf = (result?: string): "w" | "b" | "draw" | undefined =>
  result === "1-0" ? "w" : result === "0-1" ? "b" : result === "1/2-1/2" ? "draw" : undefined;

const TERMINATIONS: [RegExp, string][] = [
  [/checkmate/i, "por jaque mate"],
  [/resignation/i, "por abandono"],
  [/insufficient material/i, "por material insuficiente"],
  [/time/i, "por tiempo"],
  [/abandon/i, "por abandono"],
  [/repetition/i, "por repetición"],
  [/agreement/i, "por acuerdo"],
  [/stalemate/i, "por ahogado"],
  [/50/i, "por la regla de 50 jugadas"],
];
const terminationText = (termination?: string) =>
  TERMINATIONS.find(([re]) => termination && re.test(termination))?.[1] ?? "";

/** Resultado contado desde tu lado (si eres uno de los jugadores). */
const describeResult = (game: Game, me: string) => {
  const winner = winnerOf(game.result);
  const myColor =
    me && game.white.name?.toLowerCase() === me
      ? "w"
      : me && game.black.name?.toLowerCase() === me
        ? "b"
        : undefined;
  const how = terminationText(game.termination);
  if (!winner) return { outcome: "unknown" as Outcome, title: "Sin terminar", myColor, winner };
  if (winner === "draw")
    return { outcome: "draw" as Outcome, title: `Tablas ${how}`.trim(), myColor, winner };
  if (!myColor)
    return {
      outcome: "unknown" as Outcome,
      title: `Ganan ${winner === "w" ? "blancas" : "negras"} ${how}`.trim(),
      myColor,
      winner,
    };
  const won = winner === myColor;
  return {
    outcome: (won ? "win" : "loss") as Outcome,
    title: `${won ? "Ganaste" : "Perdiste"} ${how}`.trim(),
    myColor,
    winner,
  };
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
  isWinner,
  isMe,
}: {
  name: string;
  rating?: number;
  color: "white" | "black";
  accuracy?: number;
  isWinner?: boolean;
  isMe?: boolean;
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
        fontWeight={isWinner ? 800 : 600}
        color={isWinner ? "text.primary" : "#a3a19e"}
        sx={{ minWidth: 0, flex: 1 }}
        title={name}
      >
        {name}
        {isMe && (
          <Typography component="span" color="text.secondary" ml={0.5} fontSize="0.8em">
            (tú)
          </Typography>
        )}
        {rating ? (
          <Typography component="span" color="text.secondary" ml={0.5} fontSize="0.85em">
            {rating}
          </Typography>
        ) : null}
        {isWinner && (
          <Box component="span" ml={0.6} sx={{ verticalAlign: "-2px" }}>
            <Icon icon="mdi:trophy" width="15px" color="#f7c631" />
          </Box>
        )}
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
  const PAGE = 30;
  const [visible, setVisible] = useState(PAGE);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [menu, setMenu] = useState<{ anchor: HTMLElement; game: Game } | null>(null);
  const me = useMemo(() => (games.length ? getStoredChessComUser().toLowerCase() : ""), [games.length]);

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
          <LoadGameButton label="Agregar partida" />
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
            onChange={(e) => {
              setSearch(e.target.value);
              setVisible(PAGE);
            }}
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
            {sortedGames.slice(0, visible).map((game) => {
              const r = describeResult(game, me);
              const style = OUTCOME_STYLE[r.outcome];
              const acc = game.eval?.accuracy;
              const elo = game.eval?.estimatedElo;
              const moves = movesCount(game.pgn);
              const myElo = r.myColor && elo ? Math.round(r.myColor === "w" ? elo.white : elo.black) : undefined;
              return (
                <Paper
                  key={game.id}
                  onClick={() => handleOpen(game.id)}
                  sx={{
                    p: 1.5,
                    pl: 2,
                    borderRadius: 2,
                    cursor: "pointer",
                    position: "relative",
                    overflow: "hidden",
                    backgroundColor: "#262522",
                    border: "1px solid #3c3a37",
                    transition: "background-color .15s",
                    "&:hover": { backgroundColor: "#2f2d2a" },
                    "&::before": {
                      content: '""',
                      position: "absolute",
                      left: 0,
                      top: 0,
                      bottom: 0,
                      width: 5,
                      backgroundColor: style.color,
                    },
                  }}
                >
                  <Stack direction="row" alignItems="center" spacing={1} mb={1}>
                    <Box
                      sx={{
                        width: 26,
                        height: 26,
                        borderRadius: "6px",
                        flexShrink: 0,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        backgroundColor: style.color,
                        color: "#fff",
                      }}
                    >
                      <Icon icon={style.icon} width="20px" />
                    </Box>
                    <Typography fontWeight={900} color={style.color} noWrap sx={{ flex: 1, minWidth: 0 }}>
                      {r.title}
                    </Typography>
                    <Typography variant="body2" color="text.secondary" fontWeight={700} flexShrink={0}>
                      {game.result === "1/2-1/2" ? "½-½" : (game.result ?? "")}
                    </Typography>
                    <IconButton
                      size="small"
                      aria-label="Más opciones"
                      onClick={(e) => {
                        e.stopPropagation();
                        setMenu({ anchor: e.currentTarget, game });
                      }}
                      sx={{ mr: -0.5 }}
                    >
                      <Icon icon={copiedId === game.id ? "ri:check-line" : "mdi:dots-vertical"} width="20px" />
                    </IconButton>
                  </Stack>

                  <Stack spacing={0.6}>
                    <PlayerLine
                      name={game.white.name}
                      rating={game.white.rating}
                      color="white"
                      accuracy={acc?.white}
                      isWinner={r.winner === "w"}
                      isMe={r.myColor === "w"}
                    />
                    <PlayerLine
                      name={game.black.name}
                      rating={game.black.rating}
                      color="black"
                      accuracy={acc?.black}
                      isWinner={r.winner === "b"}
                      isMe={r.myColor === "b"}
                    />
                  </Stack>

                  <Stack direction="row" spacing={1} alignItems="center" mt={1} flexWrap="wrap" useFlexGap>
                    <Typography variant="caption" color="text.secondary">
                      {formatDate(game)}
                      {moves ? ` · ${moves} jugadas` : ""}
                      {myElo ? ` · tu rendimiento ${myElo}` : ""}
                    </Typography>
                    {!game.eval && (
                      <Chip label="Sin analizar" size="small" sx={{ height: 18, fontSize: "0.7rem" }} />
                    )}
                  </Stack>
                </Paper>
              );
            })}
            {sortedGames.length > visible && (
              <Button
                variant="outlined"
                onClick={() => setVisible((v) => v + PAGE)}
                sx={{ py: 1.2, fontWeight: 800 }}
              >
                Ver más partidas ({sortedGames.length - visible} más)
              </Button>
            )}
            <Menu
              anchorEl={menu?.anchor}
              open={!!menu}
              onClose={() => setMenu(null)}
              onClick={(e) => e.stopPropagation()}
            >
              <MenuItem
                onClick={() => {
                  if (menu) handleCopy(menu.game);
                  setMenu(null);
                }}
              >
                <Icon icon="ri:clipboard-line" width="18px" style={{ marginRight: 10 }} />
                Copiar PGN
              </MenuItem>
              <MenuItem
                sx={{ color: "#fa412d" }}
                onClick={() => {
                  const g = menu?.game;
                  setMenu(null);
                  if (g) handleDelete(g);
                }}
              >
                <Icon icon="mdi:delete-outline" width="18px" style={{ marginRight: 10 }} />
                Borrar
              </MenuItem>
            </Menu>
          </Stack>
        )}
      </Box>
    </Grid>
  );
}
