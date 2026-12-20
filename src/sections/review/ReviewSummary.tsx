import { Avatar, Box, Button, Divider, Stack, Typography } from "@mui/material";
import { Icon } from "@iconify/react";
import { useMemo, useState } from "react";
import { MoveClassification } from "@/types/enums";
import { PositionEval } from "@/types/eval";
import { getLineWinPercentage } from "@/lib/engine/helpers/winPercentage";
import { usePlayersData } from "@/hooks/usePlayersData";
import { gameAtom } from "@/sections/analysis/states";
import LoadGameDialog from "@/sections/loadGame/loadGameDialog";
import CoachRow, { ClassIcon } from "./CoachRow";
import ReviewGraph from "./ReviewGraph";
import { CLASS_INFO, SUMMARY_ORDER, summaryMessage } from "./coach";
import { useReview } from "./useReview";

const winOf = (p?: PositionEval) => (p?.lines?.[0] ? getLineWinPercentage(p.lines[0]) : 50);

const totalMaterial = (fen: string) => {
  const v: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };
  return [...fen.split(" ")[0].toLowerCase()].reduce((a, c) => a + (v[c] ?? 0), 0);
};

type Phase = "opening" | "tactics" | "strategy" | "endgame";
const PHASES: { key: Phase; label: string }[] = [
  { key: "opening", label: "Apertura" },
  { key: "tactics", label: "Táctica" },
  { key: "strategy", label: "Estrategia" },
  { key: "endgame", label: "Final" },
];

const phaseIcon = (acc?: number): MoveClassification | undefined => {
  if (acc === undefined) return undefined;
  if (acc >= 85) return MoveClassification.Best;
  if (acc >= 70) return MoveClassification.Okay;
  if (acc >= 55) return MoveClassification.Inaccuracy;
  if (acc >= 40) return MoveClassification.Mistake;
  return MoveClassification.Blunder;
};

function PlayerBox({ name, avatarUrl, white }: { name: string; avatarUrl?: string; white: boolean }) {
  return (
    <Stack alignItems="center" spacing={1} minWidth={0} width="100%">
      <Typography fontWeight={800} noWrap maxWidth="100%" fontSize={{ xs: "0.95rem", sm: "1.05rem" }}>
        {name}
      </Typography>
      <Box
        sx={{
          p: "5px",
          borderRadius: "10px",
          backgroundColor: white ? "#ffffff" : "#3c3a37",
          border: white ? "none" : "3px solid #81b64c",
        }}
      >
        <Avatar
          variant="rounded"
          src={avatarUrl}
          sx={{
            width: { xs: 64, sm: 76 },
            height: { xs: 64, sm: 76 },
            fontSize: "2.2rem",
            fontWeight: 800,
            backgroundColor: white ? "#e8e6e3" : "#1d7fc4",
            color: white ? "#7a7875" : "#fff",
          }}
        >
          {name?.[0]?.toUpperCase()}
        </Avatar>
      </Box>
    </Stack>
  );
}

function Row({
  label,
  white,
  middle,
  black,
}: {
  label: React.ReactNode;
  white: React.ReactNode;
  middle?: React.ReactNode;
  black: React.ReactNode;
}) {
  return (
    <Box
      sx={{
        display: "grid",
        gridTemplateColumns: "minmax(0,1.25fr) minmax(0,1fr) 56px minmax(0,1fr)",
        alignItems: "center",
        columnGap: 1,
        py: 0.9,
      }}
    >
      <Box sx={{ fontWeight: 800, fontSize: { xs: "1rem", sm: "1.1rem" } }}>{label}</Box>
      <Box display="flex" justifyContent="center">{white}</Box>
      <Box display="flex" justifyContent="center">{middle}</Box>
      <Box display="flex" justifyContent="center">{black}</Box>
    </Box>
  );
}

const ScoreBox = ({ value, light }: { value: string; light: boolean }) => (
  <Box
    sx={{
      width: "100%",
      maxWidth: 130,
      textAlign: "center",
      py: { xs: 1, sm: 1.3 },
      borderRadius: "8px",
      fontWeight: 900,
      fontSize: { xs: "1.45rem", sm: "1.7rem" },
      backgroundColor: light ? "#f0f0f0" : "#4b4847",
      color: light ? "#262421" : "#ffffff",
    }}
  >
    {value}
  </Box>
);

export default function ReviewSummary() {
  const { positions, history, gameEval, actions, game } = useReview();
  const { white, black } = usePlayersData(gameAtom);
  const [showAll, setShowAll] = useState(true);
  const [openLoad, setOpenLoad] = useState(false);
  const [shared, setShared] = useState(false);

  const counts = useMemo(() => {
    const c = { w: {} as Record<string, number>, b: {} as Record<string, number> };
    positions.forEach((p, i) => {
      if (i === 0 || !p.moveClassification) return;
      const side = i % 2 === 1 ? "w" : "b";
      c[side][p.moveClassification] = (c[side][p.moveClassification] ?? 0) + 1;
    });
    return c;
  }, [positions]);

  const phases = useMemo(() => {
    const acc: Record<"w" | "b", Record<Phase, number[]>> = {
      w: { opening: [], tactics: [], strategy: [], endgame: [] },
      b: { opening: [], tactics: [], strategy: [], endgame: [] },
    };
    history.forEach((m, idx) => {
      const i = idx + 1;
      const before = positions[i - 1];
      const after = positions[i];
      if (!before || !after) return;
      const cls = after.moveClassification;
      if (cls === MoveClassification.Forced) return;
      const side = m.color;
      const wb = side === "w" ? winOf(before) : 100 - winOf(before);
      const wa = side === "w" ? winOf(after) : 100 - winOf(after);
      const loss = Math.max(0, wb - wa);
      const a = Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669));
      let phase: Phase;
      const l1 = before.lines?.[0];
      const l2 = before.lines?.[1];
      const gap = l1 && l2 ? Math.abs(getLineWinPercentage(l1) - getLineWinPercentage(l2)) : 0;
      const prevCls = before.moveClassification;
      if (totalMaterial(m.before) <= 32) phase = "endgame";
      else if (cls === MoveClassification.Opening || i <= 20) phase = "opening";
      else if (
        gap >= 15 ||
        prevCls === MoveClassification.Mistake ||
        prevCls === MoveClassification.Blunder
      )
        phase = "tactics";
      else phase = "strategy";
      acc[side][phase].push(a);
    });
    const avg = (arr: number[]) => (arr.length ? arr.reduce((x, y) => x + y, 0) / arr.length : undefined);
    return {
      w: Object.fromEntries(PHASES.map((p) => [p.key, avg(acc.w[p.key])])) as Record<Phase, number | undefined>,
      b: Object.fromEntries(PHASES.map((p) => [p.key, avg(acc.b[p.key])])) as Record<Phase, number | undefined>,
    };
  }, [history, positions]);

  if (!gameEval) return null;

  const rows = showAll
    ? SUMMARY_ORDER
    : SUMMARY_ORDER.filter((c) => (counts.w[c] ?? 0) + (counts.b[c] ?? 0) > 0);

  const handleShare = async () => {
    const pgn = game.pgn();
    const text = `${white.name} vs ${black.name} — precisión ${gameEval.accuracy.white.toFixed(1)} / ${gameEval.accuracy.black.toFixed(1)}\n\n${pgn}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: "Revisión de partida", text });
        return;
      }
    } catch {
      return;
    }
    await navigator.clipboard?.writeText?.(text);
    setShared(true);
    setTimeout(() => setShared(false), 1800);
  };

  return (
    <Stack spacing={2} width="100%" pb={{ xs: 11, lg: 2 }}>
      <CoachRow big>{summaryMessage(positions)}</CoachRow>

      <ReviewGraph positions={positions} height={110} onSelect={(n) => actions.goTo(Math.max(1, n))} />

      <Box>
        <Row
          label="Jugadores"
          white={<PlayerBox name={white.name} avatarUrl={white.avatarUrl} white />}
          black={<PlayerBox name={black.name} avatarUrl={black.avatarUrl} white={false} />}
        />
        <Row
          label="Precisión"
          white={<ScoreBox value={gameEval.accuracy.white.toFixed(1)} light />}
          black={<ScoreBox value={gameEval.accuracy.black.toFixed(1)} light={false} />}
        />
        {gameEval.chesscomAccuracy && (
          <Row
            label="En Chess.com"
            white={
              <Typography fontWeight={800} color="text.secondary">
                {gameEval.chesscomAccuracy.white.toFixed(1)}
              </Typography>
            }
            black={
              <Typography fontWeight={800} color="text.secondary">
                {gameEval.chesscomAccuracy.black.toFixed(1)}
              </Typography>
            }
          />
        )}
        <Divider sx={{ my: 1.2, borderColor: "#3c3a37" }} />

        {rows.map((c) => (
          <Row
            key={c}
            label={CLASS_INFO[c].label}
            white={
              <Typography fontWeight={900} fontSize={{ xs: "1.5rem", sm: "1.7rem" }} color={CLASS_INFO[c].color}>
                {counts.w[c] ?? 0}
              </Typography>
            }
            middle={<ClassIcon cls={c} size={36} />}
            black={
              <Typography fontWeight={900} fontSize={{ xs: "1.5rem", sm: "1.7rem" }} color={CLASS_INFO[c].color}>
                {counts.b[c] ?? 0}
              </Typography>
            }
          />
        ))}
        <Box display="flex" justifyContent="center">
          <Button
            onClick={() => setShowAll((v) => !v)}
            sx={{ color: "#9e9c99", minWidth: 0 }}
            aria-label={showAll ? "Ocultar vacías" : "Mostrar todas"}
          >
            <Icon icon={showAll ? "mdi:chevron-up" : "mdi:chevron-down"} width={36} />
          </Button>
        </Box>
        <Divider sx={{ mb: 1.2, borderColor: "#3c3a37" }} />

        {gameEval.estimatedElo && (
          <Row
            label="Rendimiento"
            white={<ScoreBox value={String(Math.round(gameEval.estimatedElo.white))} light />}
            black={<ScoreBox value={String(Math.round(gameEval.estimatedElo.black))} light={false} />}
          />
        )}

        <Typography textAlign="center" fontWeight={900} fontSize={{ xs: "1.6rem", sm: "1.8rem" }} mt={2} mb={1}>
          Estadísticas avanzadas
        </Typography>
        {PHASES.map((p) => {
          const wi = phaseIcon(phases.w[p.key]);
          const bi = phaseIcon(phases.b[p.key]);
          return (
            <Row
              key={p.key}
              label={p.label}
              white={wi ? <ClassIcon cls={wi} size={36} /> : <Typography color="#6b6966">—</Typography>}
              black={bi ? <ClassIcon cls={bi} size={36} /> : <Typography color="#6b6966">—</Typography>}
            />
          );
        })}
      </Box>

      <Stack direction="row" spacing={1.5}>
        <Button
          fullWidth
          onClick={handleShare}
          startIcon={<Icon icon="mdi:share-variant" />}
          sx={actionBtn}
        >
          {shared ? "¡Copiado!" : "Compartir"}
        </Button>
        <Button
          fullWidth
          onClick={() => setOpenLoad(true)}
          startIcon={<Icon icon="mdi:plus" />}
          sx={actionBtn}
        >
          Nueva partida
        </Button>
      </Stack>
      <Button onClick={actions.toAnalysis} sx={{ ...actionBtn, py: 1 }} startIcon={<Icon icon="mdi:magnify" />}>
        Análisis completo
      </Button>

      <Box
        sx={{
          position: { xs: "fixed", lg: "static" },
          left: 0,
          right: 0,
          bottom: 0,
          p: { xs: 1.5, lg: 0 },
          backgroundColor: { xs: "#302e2b", lg: "transparent" },
          zIndex: 20,
        }}
      >
        <Button fullWidth variant="contained" onClick={actions.startReview} sx={bigGreen}>
          Iniciar revisión
        </Button>
      </Box>

      <LoadGameDialog open={openLoad} onClose={() => setOpenLoad(false)} />
    </Stack>
  );
}

export const actionBtn = {
  py: 1.6,
  borderRadius: "10px",
  backgroundColor: "#3c3a37",
  color: "#ffffff",
  fontWeight: 800,
  fontSize: "1.05rem",
  boxShadow: "0 4px 0 #2b2927",
  "&:hover": { backgroundColor: "#4a4845" },
};

export const bigGreen = {
  py: { xs: 1.6, sm: 1.8 },
  borderRadius: "12px",
  fontSize: { xs: "1.45rem", sm: "1.6rem" },
  fontWeight: 900,
  background: "linear-gradient(#95c95a, #81b64c)",
  boxShadow: "0 5px 0 #45753c !important",
  color: "#ffffff",
  "&:hover": { background: "linear-gradient(#a3d468, #8bc155)" },
};
