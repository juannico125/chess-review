// Patrones de tus resultados: a qué hora juegas mejor, qué pasa después de
// perder, cuántas partidas seguidas te convienen y contra qué rivales.
import { GameSummary } from "./analyzeHistory";

export interface Bucket {
  label: string;
  n: number;
  wins: number;
  draws: number;
  losses: number;
  /** % de puntos: victoria = 1, tablas = 0,5 */
  score: number;
  accuracy?: number;
}

const bucket = (label: string, gs: GameSummary[]): Bucket => {
  const wins = gs.filter((g) => g.result === "win").length;
  const draws = gs.filter((g) => g.result === "draw").length;
  const losses = gs.filter((g) => g.result === "loss").length;
  const n = wins + draws + losses;
  const accs = gs.map((g) => g.accuracy).filter((a) => Number.isFinite(a));
  return {
    label,
    n,
    wins,
    draws,
    losses,
    score: n ? ((wins + draws / 2) / n) * 100 : 0,
    accuracy: accs.length
      ? accs.reduce((a, b) => a + b, 0) / accs.length
      : undefined,
  };
};

export const HOUR_BLOCKS: { label: string; from: number; to: number }[] = [
  { label: "Madrugada (0 a 6)", from: 0, to: 6 },
  { label: "6 a 9", from: 6, to: 9 },
  { label: "9 a 12", from: 9, to: 12 },
  { label: "12 a 15", from: 12, to: 15 },
  { label: "15 a 18", from: 15, to: 18 },
  { label: "18 a 21", from: 18, to: 21 },
  { label: "21 a 24", from: 21, to: 24 },
];

/** Resultados según la hora (de tu dispositivo) en que terminó la partida. */
export function byHour(games: GameSummary[]): Bucket[] {
  return HOUR_BLOCKS.map((b) =>
    bucket(
      b.label,
      games.filter((g) => {
        const h = new Date(g.date).getHours();
        return h >= b.from && h < b.to;
      })
    )
  ).filter((b) => b.n > 0);
}

/** Dos partidas con menos de 45 minutos entre sí son de la misma sesión. */
const SESSION_GAP = 45 * 60 * 1000;

export interface SessionInsights {
  afterWin: Bucket;
  afterLoss: Bucket;
  afterTwoLosses: Bucket;
  byPosition: Bucket[]; // 1.ª-2.ª partida de la sesión, 3.ª-5.ª, 6.ª o más
  sessions: number;
  avgPerSession: number;
}

/** Cómo te va según lo que pasó en la partida anterior de la misma sesión. */
export function sessionInsights(games: GameSummary[]): SessionInsights {
  const sorted = [...games].sort((a, b) => a.date - b.date);
  const afterWin: GameSummary[] = [];
  const afterLoss: GameSummary[] = [];
  const afterTwoLosses: GameSummary[] = [];
  const pos: GameSummary[][] = [[], [], []];
  let sessions = 0;
  let idx = 0;
  let lossStreak = 0;
  sorted.forEach((g, i) => {
    const prev = sorted[i - 1];
    const sameSession = prev && g.date - prev.date < SESSION_GAP;
    if (!sameSession) {
      sessions++;
      idx = 0;
      lossStreak = 0;
    } else {
      if (prev.result === "win") afterWin.push(g);
      if (prev.result === "loss") afterLoss.push(g);
      if (lossStreak >= 2) afterTwoLosses.push(g);
    }
    idx++;
    pos[idx <= 2 ? 0 : idx <= 5 ? 1 : 2].push(g);
    lossStreak = g.result === "loss" ? lossStreak + 1 : 0;
  });
  return {
    afterWin: bucket("Después de ganar", afterWin),
    afterLoss: bucket("Después de perder", afterLoss),
    afterTwoLosses: bucket("Después de 2 derrotas seguidas", afterTwoLosses),
    byPosition: [
      bucket("1.ª y 2.ª partida", pos[0]),
      bucket("3.ª a 5.ª partida", pos[1]),
      bucket("6.ª en adelante", pos[2]),
    ],
    sessions,
    avgPerSession: sessions ? sorted.length / sessions : 0,
  };
}

/** Resultados según la diferencia de rating con tu rival. */
export function byOpponentStrength(games: GameSummary[]): Bucket[] {
  const withRatings = games.filter((g) => g.myRating && g.opponentRating);
  const diff = (g: GameSummary) => g.opponentRating! - g.myRating!;
  return [
    bucket(
      "Rival 100+ más fuerte",
      withRatings.filter((g) => diff(g) >= 100)
    ),
    bucket(
      "Rival parecido (±100)",
      withRatings.filter((g) => Math.abs(diff(g)) < 100)
    ),
    bucket(
      "Rival 100+ más débil",
      withRatings.filter((g) => diff(g) <= -100)
    ),
  ].filter((b) => b.n > 0);
}

export const MIN_SAMPLE = 12;
