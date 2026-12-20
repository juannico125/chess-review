import {
  Box,
  Button,
  Chip,
  LinearProgress,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { Icon } from "@iconify/react";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/router";
import {
  Area,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { PageTitle } from "@/components/pageTitle";
import SyncBanner from "@/sections/cloud/SyncBanner";
import { useGameDatabase } from "@/hooks/useGameDatabase";
import { getStoredChessComUser } from "@/lib/cloudGames";
import {
  analyzeHistory,
  GameSummary,
  openingTable,
  TimeClass,
} from "@/lib/stats/analyzeHistory";
import { MISTAKE_LABELS, MistakeCategory, CLASS_INFO, SUMMARY_ORDER } from "@/sections/review/coach";
import { ClassIcon } from "@/sections/review/CoachRow";
import { MoveClassification } from "@/types/enums";

const card = {
  p: { xs: 2, sm: 2.5 },
  borderRadius: "12px",
  backgroundColor: "#262522",
  border: "1px solid #3c3a37",
  backgroundImage: "none",
};

const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);
const fmt1 = (n?: number) => (n === undefined ? "—" : n.toFixed(1));

function Section({ title, icon, children }: { title: string; icon: string; children: React.ReactNode }) {
  return (
    <Paper sx={card}>
      <Stack direction="row" spacing={1} alignItems="center" mb={1.5}>
        <Icon icon={icon} width={24} color="#81b64c" />
        <Typography fontWeight={900} fontSize="1.15rem">
          {title}
        </Typography>
      </Stack>
      {children}
    </Paper>
  );
}

function Metric({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <Paper sx={{ ...card, flex: 1, minWidth: 0, textAlign: "center", p: 1.6 }}>
      <Typography color="text.secondary" fontWeight={700} fontSize="0.85rem" noWrap>
        {label}
      </Typography>
      <Typography fontWeight={900} fontSize={{ xs: "2rem", sm: "2.2rem" }} lineHeight={1.2}>
        {value}
      </Typography>
      {sub && (
        <Typography color="text.secondary" fontSize="0.8rem">
          {sub}
        </Typography>
      )}
    </Paper>
  );
}

function ResultBar({ w, d, l }: { w: number; d: number; l: number }) {
  const t = w + d + l || 1;
  return (
    <Box sx={{ display: "flex", height: 10, borderRadius: 5, overflow: "hidden", width: "100%" }}>
      <Box sx={{ width: `${(w / t) * 100}%`, backgroundColor: "#81b64c" }} />
      <Box sx={{ width: `${(d / t) * 100}%`, backgroundColor: "#9e9c99" }} />
      <Box sx={{ width: `${(l / t) * 100}%`, backgroundColor: "#fa412d" }} />
    </Box>
  );
}

function ResultsCard({ w, d, l }: { w: number; d: number; l: number }) {
  const t = w + d + l;
  const items = [
    { label: "Victorias", value: w, color: "#81b64c" },
    { label: "Tablas", value: d, color: "#9e9c99" },
    { label: "Derrotas", value: l, color: "#fa412d" },
  ];
  return (
    <Paper sx={{ ...card, p: 2 }}>
      <Stack direction="row" justifyContent="space-between" alignItems="baseline" mb={1.2}>
        <Typography fontWeight={900}>Resultados</Typography>
        <Typography color="text.secondary" fontSize="0.85rem">
          ganas el {pct(w, t)}% · {t} partidas
        </Typography>
      </Stack>
      <Stack direction="row" mb={1.4}>
        {items.map((it) => (
          <Box key={it.label} flex={1} textAlign="center">
            <Typography fontWeight={900} fontSize={{ xs: "1.9rem", sm: "2.2rem" }} lineHeight={1.1} color={it.color}>
              {it.value}
            </Typography>
            <Typography color="text.secondary" fontSize="0.85rem" fontWeight={700}>
              {it.label}
            </Typography>
          </Box>
        ))}
      </Stack>
      <ResultBar w={w} d={d} l={l} />
    </Paper>
  );
}

const TC_LABEL: Record<TimeClass, string> = {
  bullet: "Bullet",
  blitz: "Blitz",
  rapid: "Rápidas",
  daily: "Diarias",
  unknown: "Otras",
};

function GameLink({ g, note }: { g: GameSummary; note?: string }) {
  const router = useRouter();
  const res = g.result === "win" ? "Ganaste" : g.result === "draw" ? "Tablas" : "Perdiste";
  return (
    <Stack
      direction="row"
      alignItems="center"
      spacing={1}
      onClick={() => router.push({ pathname: "/", query: { gameId: g.gameId } })}
      sx={{ cursor: "pointer", py: 0.8, borderBottom: "1px solid #3c3a37", "&:hover": { opacity: 0.85 } }}
    >
      <Box sx={{ width: 10, height: 10, borderRadius: "2px", backgroundColor: g.side === "w" ? "#fff" : "#1f1e1c", border: "1px solid #6b6966" }} />
      <Typography fontWeight={700} flex={1} noWrap>
        vs {g.opponent}
        {g.opponentRating ? ` (${g.opponentRating})` : ""}
      </Typography>
      <Typography color="text.secondary" fontSize="0.85rem" noWrap>
        {note ?? res}
      </Typography>
      <Icon icon="mdi:chevron-right" width={22} />
    </Stack>
  );
}

export default function StatsPage() {
  const { games } = useGameDatabase(true);
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [openCat, setOpenCat] = useState<MistakeCategory | null>(null);

  useEffect(() => setUsername(getStoredChessComUser()), []);

  const stats = useMemo(() => (username ? analyzeHistory(games, username) : undefined), [games, username]);
  const openings = useMemo(() => (stats ? openingTable(stats.games) : []), [stats]);

  const n = stats?.games.length ?? 0;
  const record = useMemo(() => {
    const r = { w: 0, d: 0, l: 0 };
    stats?.games.forEach((g) => {
      if (g.result === "win") r.w++;
      else if (g.result === "draw") r.d++;
      else if (g.result === "loss") r.l++;
    });
    return r;
  }, [stats]);

  const avg = (arr: number[]) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : undefined);
  const avgAcc = avg(stats?.games.map((g) => g.accuracy) ?? []);
  const avgPerf = avg(stats?.games.filter((g) => g.performance).map((g) => g.performance!) ?? []);
  // Rating de la partida más reciente (las partidas vienen ordenadas por fecha)
  const currentRating = stats?.games.filter((g) => g.myRating).at(-1)?.myRating;

  const trend = useMemo(() => {
    const gs = stats?.games ?? [];
    return gs.map((g, i) => {
      const win = gs.slice(Math.max(0, i - 4), i + 1);
      return {
        i: i + 1,
        acc: Math.round(g.accuracy * 10) / 10,
        media: Math.round((win.reduce((a, b) => a + b.accuracy, 0) / win.length) * 10) / 10,
        rival: g.opponent,
      };
    });
  }, [stats]);

  const cats = useMemo(
    () =>
      stats
        ? (Object.keys(stats.categoryCounts) as MistakeCategory[])
            .filter((c) => stats.categoryCounts[c] > 0)
            .sort((a, b) => stats.categoryCounts[b] - stats.categoryCounts[a])
        : [],
    [stats]
  );
  const maxCat = cats.length ? stats!.categoryCounts[cats[0]] : 1;
  // Para el titular: el error concreto más frecuente (no el genérico de "plan")
  const headline = useMemo(() => {
    if (!stats) return undefined;
    const concrete = cats.filter((c) => c !== "positional");
    return concrete.sort((a, b) => stats.categoryGames[b] - stats.categoryGames[a])[0] ?? cats[0];
  }, [cats, stats]);

  const byColor = (side: "w" | "b") => {
    const gs = stats?.games.filter((g) => g.side === side) ?? [];
    return {
      n: gs.length,
      w: gs.filter((g) => g.result === "win").length,
      d: gs.filter((g) => g.result === "draw").length,
      l: gs.filter((g) => g.result === "loss").length,
      acc: avg(gs.map((g) => g.accuracy)),
    };
  };
  const byTc = useMemo(() => {
    const groups = new Map<TimeClass, GameSummary[]>();
    stats?.games.forEach((g) => groups.set(g.timeClass, [...(groups.get(g.timeClass) ?? []), g]));
    return [...groups.entries()].sort((a, b) => b[1].length - a[1].length);
  }, [stats]);

  const trainCount = stats?.mistakes.filter((m) =>
    [MoveClassification.Mistake, MoveClassification.Miss, MoveClassification.Blunder].includes(m.cls)
  ).length;

  if (!username) {
    return (
      <Box maxWidth={520} mx="auto" mt={6} px={1}>
        <PageTitle title="Mis estadísticas" />
        <Paper sx={card}>
          <Typography fontWeight={900} fontSize="1.3rem" mb={1}>
            ¿Cuál es tu usuario de Chess.com?
          </Typography>
          <Typography color="text.secondary" mb={2}>
            Lo uso para saber qué jugadas son tuyas en cada partida.
          </Typography>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const v = (new FormData(e.currentTarget).get("u") as string).trim();
              if (!v) return;
              localStorage.setItem("chesscom-username", JSON.stringify(v));
              setUsername(v);
            }}
          >
            <Stack direction="row" spacing={1}>
              <TextField name="u" size="small" fullWidth placeholder="usuario" />
              <Button type="submit" variant="contained">
                Ver
              </Button>
            </Stack>
          </form>
        </Paper>
      </Box>
    );
  }

  return (
    <Box maxWidth={820} mx="auto" mt={{ xs: 1, md: 4 }} px={{ xs: 0.5, sm: 2 }} pb={6}>
      <PageTitle title="Mis estadísticas" />
      <Stack spacing={2}>
        <Box>
          <Typography variant="h5" fontWeight={900}>
            Mis estadísticas
          </Typography>
          <Typography color="text.secondary">
            {username} · {n} partida{n !== 1 && "s"} analizada{n !== 1 && "s"}
          </Typography>
        </Box>

        <SyncBanner />
        {n === 0 ? (
          <Paper sx={card}>
            <Typography fontWeight={700}>
              Todavía no hay partidas analizadas de {username}. Abre la web o analiza una partida y vuelve aquí.
            </Typography>
          </Paper>
        ) : (
          <>
            <ResultsCard w={record.w} d={record.d} l={record.l} />

            <Stack direction="row" spacing={1}>
              <Metric label="Precisión media" value={fmt1(avgAcc)} sub="de tus jugadas" />
              <Metric
                label="Tu rating"
                value={currentRating ? String(currentRating) : "—"}
                sub={avgPerf ? `juegas como ${Math.round(avgPerf)}` : undefined}
              />
            </Stack>

            {trainCount ? (
              <Button
                variant="contained"
                onClick={() => router.push("/train")}
                startIcon={<Icon icon="mdi:target" />}
                sx={{ py: 1.3, fontSize: "1.05rem", fontWeight: 900, whiteSpace: "nowrap" }}
              >
                Entrenar con tus errores
                <Box
                  component="span"
                  sx={{
                    ml: 1,
                    px: 1,
                    borderRadius: "10px",
                    fontSize: "0.8rem",
                    backgroundColor: "rgba(0,0,0,.25)",
                  }}
                >
                  {trainCount}
                </Box>
              </Button>
            ) : null}

            {/* ---- Errores más frecuentes ---- */}
            <Section title="Tus errores más frecuentes" icon="mdi:alert-circle-outline">
              {cats.length === 0 ? (
                <Typography>No hay errores registrados. ¡Impecable!</Typography>
              ) : (
                <>
                  <Typography mb={1.5}>
                    Tu error concreto más común es <b>{MISTAKE_LABELS[headline!].title.toLowerCase()}</b>: aparece en{" "}
                    <b>
                      {stats!.categoryGames[headline!]} de {n}
                    </b>{" "}
                    partidas. {MISTAKE_LABELS[headline!].tip}
                  </Typography>
                  <Stack spacing={1.2}>
                    {cats.map((c) => {
                      const examples = stats!.mistakes.filter((m) => m.category === c).slice(-5).reverse();
                      return (
                        <Box key={c}>
                          <Stack
                            direction="row"
                            alignItems="center"
                            spacing={1}
                            sx={{ cursor: "pointer" }}
                            onClick={() => setOpenCat(openCat === c ? null : c)}
                          >
                            <Box flex={1} minWidth={0}>
                              <Typography fontWeight={800} lineHeight={1.25}>
                                {MISTAKE_LABELS[c].title}
                              </Typography>
                              <Typography color="text.secondary" fontSize="0.8rem">
                                {stats!.categoryCounts[c]} veces · en el {pct(stats!.categoryGames[c], n)}% de tus partidas
                              </Typography>
                            </Box>
                            <Icon icon={openCat === c ? "mdi:chevron-up" : "mdi:chevron-down"} width={22} />
                          </Stack>
                          <LinearProgress
                            variant="determinate"
                            value={(stats!.categoryCounts[c] / maxCat) * 100}
                            sx={{
                              height: 8,
                              borderRadius: 4,
                              mt: 0.5,
                              backgroundColor: "#3c3a37",
                              "& .MuiLinearProgress-bar": { backgroundColor: c === "positional" ? "#95b776" : "#ffa459" },
                            }}
                          />
                          {openCat === c && (
                            <Box mt={1} pl={1}>
                              <Typography color="text.secondary" fontSize="0.9rem" mb={0.5}>
                                {MISTAKE_LABELS[c].tip}
                              </Typography>
                              {examples.map((m) => (
                                <Stack
                                  key={`${m.gameId}-${m.ply}`}
                                  direction="row"
                                  spacing={1}
                                  alignItems="center"
                                  onClick={() =>
                                    router.push({ pathname: "/", query: { gameId: m.gameId, move: m.ply } })
                                  }
                                  sx={{ cursor: "pointer", py: 0.6, "&:hover": { opacity: 0.8 } }}
                                >
                                  <ClassIcon cls={m.cls} size={20} />
                                  <Typography fontWeight={800}>
                                    {Math.ceil(m.ply / 2)}
                                    {m.ply % 2 ? "." : "..."} {m.san}
                                  </Typography>
                                  <Typography color="text.secondary" fontSize="0.9rem" flex={1} noWrap>
                                    vs {m.opponent}
                                  </Typography>
                                  <Typography color="#81b64c" fontWeight={800} fontSize="0.9rem">
                                    Ver
                                  </Typography>
                                </Stack>
                              ))}
                            </Box>
                          )}
                        </Box>
                      );
                    })}
                  </Stack>
                </>
              )}
            </Section>

            {/* ---- Tendencia ---- */}
            <Section title="Tu precisión, partida a partida" icon="mdi:chart-line">
              <Box height={190}>
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={trend} margin={{ top: 5, right: 8, left: -22, bottom: 0 }}>
                    <XAxis dataKey="i" tick={{ fill: "#9e9c99", fontSize: 11 }} minTickGap={24} />
                    <YAxis domain={[0, 100]} tick={{ fill: "#9e9c99", fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{ backgroundColor: "#262522", border: "1px solid #3c3a37" }}
                      formatter={(v: number, k: string) => [v, k === "acc" ? "Precisión" : "Media (5)"]}
                      labelFormatter={(l, p) => `Partida ${l}${p?.[0] ? " vs " + p[0].payload.rival : ""}`}
                    />
                    <Area type="monotone" dataKey="acc" stroke="none" fill="#81b64c" fillOpacity={0.25} />
                    <Line type="monotone" dataKey="media" stroke="#81b64c" strokeWidth={3} dot={false} />
                  </ComposedChart>
                </ResponsiveContainer>
              </Box>
              {trend.length >= 6 && (
                <Typography color="text.secondary" fontSize="0.9rem" mt={1}>
                  {(() => {
                    const half = Math.floor(trend.length / 2);
                    const a = trend.slice(0, half).reduce((s, x) => s + x.acc, 0) / half;
                    const b = trend.slice(half).reduce((s, x) => s + x.acc, 0) / (trend.length - half);
                    const d = b - a;
                    return Math.abs(d) < 2
                      ? "Tu precisión se mantiene estable."
                      : d > 0
                        ? `Vas mejorando: +${d.toFixed(1)} puntos de precisión en tus partidas más recientes.`
                        : `Tus partidas recientes tienen ${(-d).toFixed(1)} puntos menos de precisión.`;
                  })()}
                </Typography>
              )}
            </Section>

            {/* ---- Colores ---- */}
            <Section title="Blancas vs negras" icon="mdi:chess-pawn">
              <Stack direction="row" spacing={2}>
                {(["w", "b"] as const).map((s) => {
                  const c = byColor(s);
                  return (
                    <Box key={s} flex={1}>
                      <Typography fontWeight={800} mb={0.5}>
                        {s === "w" ? "Con blancas" : "Con negras"} ({c.n})
                      </Typography>
                      <ResultBar w={c.w} d={c.d} l={c.l} />
                      <Typography color="text.secondary" fontSize="0.9rem" mt={0.5}>
                        {pct(c.w, c.n)}% victorias · precisión {fmt1(c.acc)}
                      </Typography>
                    </Box>
                  );
                })}
              </Stack>
            </Section>

            {/* ---- Ritmos ---- */}
            {byTc.length > 1 && (
              <Section title="Por ritmo de juego" icon="mdi:timer-outline">
                <Stack spacing={1.2}>
                  {byTc.map(([tc, gs]) => {
                    const w = gs.filter((g) => g.result === "win").length;
                    const d = gs.filter((g) => g.result === "draw").length;
                    const l = gs.filter((g) => g.result === "loss").length;
                    return (
                      <Box key={tc}>
                        <Stack direction="row" justifyContent="space-between">
                          <Typography fontWeight={800}>
                            {TC_LABEL[tc]} ({gs.length})
                          </Typography>
                          <Typography color="text.secondary" fontSize="0.9rem">
                            {pct(w, gs.length)}% victorias · precisión {fmt1(avg(gs.map((g) => g.accuracy)))}
                          </Typography>
                        </Stack>
                        <ResultBar w={w} d={d} l={l} />
                      </Box>
                    );
                  })}
                </Stack>
              </Section>
            )}

            {/* ---- Fases ---- */}
            <Section title="¿En qué parte de la partida fallas?" icon="mdi:chart-timeline-variant">
              <Stack spacing={1}>
                {(
                  [
                    ["opening", "Apertura"],
                    ["middlegame", "Medio juego"],
                    ["endgame", "Final"],
                  ] as const
                ).map(([k, label]) => {
                  const acc = stats!.phaseAccuracy[k];
                  const icon =
                    acc === undefined
                      ? undefined
                      : acc >= 85
                        ? "best"
                        : acc >= 70
                          ? "okay"
                          : acc >= 55
                            ? "inaccuracy"
                            : acc >= 40
                              ? "mistake"
                              : "blunder";
                  return (
                    <Stack key={k} direction="row" alignItems="center" spacing={1.2}>
                      {icon ? <ClassIcon cls={icon} size={26} /> : <Box width={26} />}
                      <Typography fontWeight={800} width={120}>
                        {label}
                      </Typography>
                      <Typography color="text.secondary" fontSize="0.9rem" flex={1}>
                        precisión {fmt1(acc)} · {stats!.phaseBlunders[k]} errores serios
                      </Typography>
                    </Stack>
                  );
                })}
                {stats!.avgFirstBlunder !== undefined && (
                  <Typography color="text.secondary" fontSize="0.9rem" pt={0.5}>
                    Cuando cometes un error grave, el primero llega en promedio en la jugada{" "}
                    <b>{Math.round(stats!.avgFirstBlunder)}</b>.
                  </Typography>
                )}
              </Stack>
            </Section>

            {/* ---- Reloj ---- */}
            {stats!.clock.available && (
              <Section title="Tu reloj" icon="mdi:clock-outline">
                <Stack direction="row" spacing={1} mb={1}>
                  <Metric
                    label="Tiempo por jugada"
                    value={stats!.clock.avgSecondsPerMove ? `${stats!.clock.avgSecondsPerMove.toFixed(1)}s` : "—"}
                  />
                  <Metric
                    label="Errores con poco tiempo"
                    value={stats!.clock.lowTimeMistakeShare !== undefined ? `${Math.round(stats!.clock.lowTimeMistakeShare)}%` : "—"}
                  />
                </Stack>
                {stats!.clock.lowTimeMistakeShare !== undefined && stats!.clock.lowTimeMoveShare !== undefined && (
                  <Typography color="text.secondary" fontSize="0.9rem">
                    {stats!.clock.lowTimeMistakeShare > stats!.clock.lowTimeMoveShare * 1.5
                      ? `Con poco tiempo te equivocas mucho más: solo el ${Math.round(stats!.clock.lowTimeMoveShare)}% de tus jugadas son con el reloj en apuros, pero ahí está el ${Math.round(stats!.clock.lowTimeMistakeShare)}% de tus errores serios. Administra mejor el tiempo en la apertura.`
                      : "La mayoría de tus errores no vienen de la falta de tiempo: son de cálculo o de no ver la jugada del rival."}
                  </Typography>
                )}
              </Section>
            )}

            {/* ---- Aperturas ---- */}
            {openings.length > 0 && (
              <Section title="Tus aperturas" icon="mdi:book-open-variant">
                <Stack spacing={1.2}>
                  {openings.slice(0, 8).map((o) => (
                    <Box key={`${o.side}${o.name}`}>
                      <Stack direction="row" alignItems="center" spacing={1}>
                        <Box sx={{ width: 10, height: 10, borderRadius: "2px", backgroundColor: o.side === "w" ? "#fff" : "#1f1e1c", border: "1px solid #6b6966" }} />
                        <Typography fontWeight={800} flex={1} noWrap>
                          {o.name}{" "}
                          <Typography component="span" color="text.secondary" fontSize="0.85rem">
                            ({o.side === "w" ? "blancas" : "negras"})
                          </Typography>
                        </Typography>
                        <Typography color="text.secondary" fontSize="0.85rem" noWrap>
                          {o.games} · {pct(o.wins, o.games)}% · {o.accuracy.toFixed(0)}
                        </Typography>
                      </Stack>
                      <ResultBar w={o.wins} d={o.draws} l={o.losses} />
                    </Box>
                  ))}
                  <Typography color="text.secondary" fontSize="0.8rem">
                    Partidas · % de victorias · precisión media
                  </Typography>
                </Stack>
              </Section>
            )}

            {/* ---- Ventajas ---- */}
            <Section title="Ventajas desperdiciadas" icon="mdi:emoticon-sad-outline">
              {stats!.wasted.length === 0 ? (
                <Typography>Cuando tuviste la partida ganada, la ganaste. ¡Bien!</Typography>
              ) : (
                <>
                  <Typography mb={1}>
                    Tuviste una ventaja decisiva y no ganaste en <b>{stats!.wasted.length}</b> de {n} partidas.
                  </Typography>
                  {stats!.wasted.slice(-6).reverse().map((g) => (
                    <GameLink key={g.gameId} g={g} />
                  ))}
                </>
              )}
            </Section>

            <Section title="Remontadas" icon="mdi:arm-flex-outline">
              {stats!.comebacks.length === 0 ? (
                <Typography>Todavía no hay remontadas registradas.</Typography>
              ) : (
                <>
                  <Typography mb={1}>
                    Estabas claramente perdido y salvaste la partida en <b>{stats!.comebacks.length}</b>{" "}
                    {stats!.comebacks.length === 1 ? "ocasión" : "ocasiones"}.
                  </Typography>
                  {stats!.comebacks.slice(-6).reverse().map((g) => (
                    <GameLink key={g.gameId} g={g} />
                  ))}
                </>
              )}
            </Section>

            {/* ---- Clasificación ---- */}
            <Section title="Cómo juegas, jugada por jugada" icon="mdi:star-circle-outline">
              <Stack direction="row" flexWrap="wrap" useFlexGap gap={1}>
                {SUMMARY_ORDER.map((c) => {
                  const total = Object.values(stats!.classCounts).reduce((a, b) => a + (b ?? 0), 0);
                  const v = stats!.classCounts[c] ?? 0;
                  return (
                    <Chip
                      key={c}
                      icon={<ClassIcon cls={c} size={20} />}
                      label={`${CLASS_INFO[c].label} ${pct(v, total)}%`}
                      sx={{ backgroundColor: "#3c3a37", color: CLASS_INFO[c].color, fontWeight: 800 }}
                    />
                  );
                })}
              </Stack>
            </Section>
          </>
        )}
      </Stack>
    </Box>
  );
}
