// Estadísticas personales a partir de todas las partidas analizadas del historial.
import { Chess, Move } from "chess.js";
import { Game } from "@/types/game";
import { MoveClassification } from "@/types/enums";
import { PositionEval } from "@/types/eval";
import { getLineWinPercentage } from "@/lib/engine/helpers/winPercentage";
import { formatUciPv, normalizePgn } from "@/lib/chess";
import { categorizeMistake, MistakeCategory } from "@/sections/review/coach";

export type Side = "w" | "b";
export type TimeClass = "bullet" | "blitz" | "rapid" | "daily" | "unknown";
export type Phase = "opening" | "middlegame" | "endgame";

export interface MistakeExample {
  gameId: number;
  ply: number; // jugada (1 = primera) para abrir la revisión ahí
  san: string;
  cls: MoveClassification;
  category: MistakeCategory;
  fenBefore: string;
  bestUci?: string;
  /** Jugadas aceptadas en el ejercicio (la mejor y las casi iguales). */
  goodUcis: string[];
  beforeEval?: PositionEval;
  side: Side;
  opponent: string;
  date?: string;
  secondsLeft?: number;
}

export interface GameSummary {
  gameId: number;
  side: Side;
  opponent: string;
  opponentRating?: number;
  myRating?: number;
  result: "win" | "loss" | "draw" | "unknown";
  accuracy: number;
  performance?: number;
  timeClass: TimeClass;
  opening?: string;
  date: number; // ms
  maxWin: number; // mejor probabilidad de ganar que tuviste (0-100)
  minWin: number; // peor probabilidad
  firstBlunderMove?: number;
}

export interface HistoryStats {
  username: string;
  games: GameSummary[];
  mistakes: MistakeExample[];
  categoryCounts: Record<MistakeCategory, number>;
  categoryGames: Record<MistakeCategory, number>;
  classCounts: Partial<Record<MoveClassification, number>>;
  phaseAccuracy: Record<Phase, number | undefined>;
  phaseBlunders: Record<Phase, number>;
  avgFirstBlunder?: number;
  clock: {
    available: boolean;
    lowTimeMistakeShare?: number; // % de errores con poco tiempo
    lowTimeMoveShare?: number; // % de jugadas con poco tiempo
    avgSecondsPerMove?: number;
  };
  wasted: GameSummary[]; // tenías la partida ganada y no ganaste
  comebacks: GameSummary[]; // estabas perdido y no perdiste
}

const BAD = [
  MoveClassification.Inaccuracy,
  MoveClassification.Mistake,
  MoveClassification.Miss,
  MoveClassification.Blunder,
];
const SERIOUS = [MoveClassification.Mistake, MoveClassification.Miss, MoveClassification.Blunder];

const win = (p?: PositionEval) => (p?.lines?.[0] ? getLineWinPercentage(p.lines[0]) : 50);

export const timeClassOf = (tc?: string): TimeClass => {
  if (!tc || tc === "-" || tc === "?") return "unknown";
  if (tc.includes("/")) return "daily";
  const [base, inc] = tc.split("+").map(Number);
  if (!Number.isFinite(base)) return "unknown";
  const total = base + 40 * (inc || 0);
  if (total < 180) return "bullet";
  if (total < 600) return "blitz";
  return "rapid";
};

const parseClocks = (pgn: string): number[] =>
  [...pgn.matchAll(/\[%clk (\d+):(\d+):(\d+(?:\.\d+)?)\]/g)].map(
    (m) => Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])
  );

const totalMaterial = (fen: string) => {
  const v: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };
  return [...fen.split(" ")[0].toLowerCase()].reduce((a, c) => a + (v[c] ?? 0), 0);
};

const phaseOf = (ply: number, fen: string, cls?: MoveClassification): Phase => {
  if (totalMaterial(fen) <= 32) return "endgame";
  if (cls === MoveClassification.Opening || ply <= 20) return "opening";
  return "middlegame";
};

const moveAccuracy = (loss: number) =>
  Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669));

/** Jugadas de la posición cuyo resultado es casi igual al de la mejor. */
const goodMoves = (pos: PositionEval | undefined, side: Side, fen: string): string[] => {
  const lines = pos?.lines ?? [];
  if (!lines.length) return [];
  const best = side === "w" ? win(pos) : 100 - win(pos);
  return lines
    .filter((l) => {
      const w = getLineWinPercentage(l);
      return best - (side === "w" ? w : 100 - w) <= 3;
    })
    .map((l) => formatUciPv(fen, [l.pv[0]])[0])
    .filter(Boolean);
};

export function sideOf(game: Game, username: string): Side | undefined {
  const u = username.trim().toLowerCase();
  if (!u) return undefined;
  if (game.white.name?.toLowerCase() === u) return "w";
  if (game.black.name?.toLowerCase() === u) return "b";
  return undefined;
}

export function analyzeHistory(all: Game[], username: string): HistoryStats {
  const categories: MistakeCategory[] = [
    "hanging",
    "fork",
    "pin",
    "discovered",
    "allowsMate",
    "missedMate",
    "missedPunish",
    "missedTactic",
    "positional",
  ];
  const categoryCounts = Object.fromEntries(categories.map((c) => [c, 0])) as Record<MistakeCategory, number>;
  const categoryGames = { ...categoryCounts };
  const classCounts: Partial<Record<MoveClassification, number>> = {};
  const phaseAcc: Record<Phase, number[]> = { opening: [], middlegame: [], endgame: [] };
  const phaseBlunders: Record<Phase, number> = { opening: 0, middlegame: 0, endgame: 0 };
  const games: GameSummary[] = [];
  const mistakes: MistakeExample[] = [];
  const firstBlunders: number[] = [];
  let clockMoves = 0;
  let lowMoves = 0;
  let clockMistakes = 0;
  let lowMistakes = 0;
  let spentTotal = 0;
  let spentCount = 0;

  for (const g of all) {
    const ev = g.eval;
    const side = sideOf(g, username);
    if (!ev || !side) continue;

    let chess: Chess;
    try {
      chess = new Chess();
      chess.loadPgn(normalizePgn(g.pgn));
    } catch {
      continue;
    }
    const history: Move[] = chess.history({ verbose: true });
    const positions = ev.positions;
    if (positions.length !== history.length + 1) continue;

    const clocks = parseClocks(g.pgn);
    const hasClock = clocks.length === history.length;
    const base = Number((g.timeControl ?? "").split("+")[0]) || undefined;
    const lowLimit = base ? Math.max(20, base * 0.1) : 30;

    let maxWin = 50;
    let minWin = 50;
    let firstBlunder: number | undefined;
    const seenCats = new Set<MistakeCategory>();
    let opening: string | undefined;

    history.forEach((move, idx) => {
      const ply = idx + 1;
      const before = positions[idx];
      const after = positions[ply];
      if (after?.opening) opening = after.opening;
      // Ventaja o desventaja en cualquier momento (también tras errores del rival)
      const wNow = side === "w" ? win(after) : 100 - win(after);
      maxWin = Math.max(maxWin, wNow);
      minWin = Math.min(minWin, wNow);
      if (move.color !== side) return;

      const wb = side === "w" ? win(before) : 100 - win(before);
      const wa = side === "w" ? win(after) : 100 - win(after);
      const cls = after?.moveClassification;
      if (cls) classCounts[cls] = (classCounts[cls] ?? 0) + 1;

      const phase = phaseOf(ply, move.before, cls);
      if (cls !== MoveClassification.Forced && cls !== MoveClassification.Opening)
        phaseAcc[phase].push(moveAccuracy(Math.max(0, wb - wa)));

      const secondsLeft = hasClock ? clocks[idx] : undefined;
      if (hasClock) {
        clockMoves++;
        if (secondsLeft! < lowLimit) lowMoves++;
        const prevOwn = idx >= 2 ? clocks[idx - 2] : base;
        if (prevOwn !== undefined) {
          const spent = prevOwn - secondsLeft!;
          if (spent >= 0 && spent < 600) {
            spentTotal += spent;
            spentCount++;
          }
        }
      }

      if (cls && BAD.includes(cls)) {
        const category = categorizeMistake({ move, before, after });
        if (SERIOUS.includes(cls)) {
          categoryCounts[category]++;
          seenCats.add(category);
        }
        if (SERIOUS.includes(cls)) {
          phaseBlunders[phase]++;
          if (firstBlunder === undefined && cls === MoveClassification.Blunder) firstBlunder = Math.ceil(ply / 2);
          if (hasClock) {
            clockMistakes++;
            if (secondsLeft! < lowLimit) lowMistakes++;
          }
        }
        mistakes.push({
          gameId: g.id,
          ply,
          san: move.san,
          cls,
          category,
          fenBefore: move.before,
          bestUci: before?.bestMove ?? before?.lines?.[0]?.pv?.[0],
          goodUcis: goodMoves(before, side, move.before),
          beforeEval: before,
          side,
          opponent: side === "w" ? g.black.name : g.white.name,
          date: g.date,
          secondsLeft,
        });
      }
    });

    seenCats.forEach((c) => categoryGames[c]++);
    if (firstBlunder !== undefined) firstBlunders.push(firstBlunder);

    const r = g.result;
    const result: GameSummary["result"] =
      r === "1/2-1/2"
        ? "draw"
        : r === "1-0"
          ? side === "w"
            ? "win"
            : "loss"
          : r === "0-1"
            ? side === "b"
              ? "win"
              : "loss"
            : "unknown";

    games.push({
      gameId: g.id,
      side,
      opponent: side === "w" ? g.black.name : g.white.name,
      opponentRating: side === "w" ? g.black.rating : g.white.rating,
      myRating: side === "w" ? g.white.rating : g.black.rating,
      result,
      accuracy: side === "w" ? ev.accuracy.white : ev.accuracy.black,
      performance: ev.estimatedElo ? (side === "w" ? ev.estimatedElo.white : ev.estimatedElo.black) : undefined,
      timeClass: timeClassOf(g.timeControl),
      opening,
      date: g.savedAt ?? (g.date ? Date.parse(g.date.replace(/\./g, "-")) : g.id),
      maxWin,
      minWin,
      firstBlunderMove: firstBlunder,
    });
  }

  games.sort((a, b) => a.date - b.date);
  const avg = (arr: number[]) => (arr.length ? arr.reduce((x, y) => x + y, 0) / arr.length : undefined);
  // Misma escala que la precisión de partida: media entre la aritmética y la armónica
  const accBlend = (arr: number[]) => {
    if (!arr.length) return undefined;
    const mean = arr.reduce((x, y) => x + y, 0) / arr.length;
    const harm = arr.length / arr.reduce((x, y) => x + 1 / Math.max(y, 5), 0);
    return (mean + harm) / 2;
  };

  return {
    username,
    games,
    mistakes,
    categoryCounts,
    categoryGames,
    classCounts,
    phaseAccuracy: {
      opening: accBlend(phaseAcc.opening),
      middlegame: accBlend(phaseAcc.middlegame),
      endgame: accBlend(phaseAcc.endgame),
    },
    phaseBlunders,
    avgFirstBlunder: avg(firstBlunders),
    clock: {
      available: clockMoves > 0,
      lowTimeMistakeShare: clockMistakes ? (lowMistakes / clockMistakes) * 100 : undefined,
      lowTimeMoveShare: clockMoves ? (lowMoves / clockMoves) * 100 : undefined,
      avgSecondsPerMove: spentCount ? spentTotal / spentCount : undefined,
    },
    // Solo ventajas decisivas (≈ +5 o más) para que la lista sea útil
    wasted: games.filter((g) => g.maxWin >= 90 && g.result !== "win"),
    comebacks: games.filter((g) => g.minWin <= 10 && (g.result === "win" || g.result === "draw")),
  };
}

export interface OpeningRow {
  name: string;
  side: Side;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  accuracy: number;
}

export function openingTable(games: GameSummary[]): OpeningRow[] {
  const map = new Map<string, OpeningRow & { accSum: number }>();
  for (const g of games) {
    if (!g.opening) continue;
    // Agrupa por la familia (antes de los dos puntos)
    const name = g.opening.split(":")[0].trim();
    const key = `${g.side}|${name}`;
    const row =
      map.get(key) ?? { name, side: g.side, games: 0, wins: 0, draws: 0, losses: 0, accuracy: 0, accSum: 0 };
    row.games++;
    if (g.result === "win") row.wins++;
    else if (g.result === "draw") row.draws++;
    else if (g.result === "loss") row.losses++;
    row.accSum += g.accuracy;
    map.set(key, row);
  }
  return [...map.values()]
    .map(({ accSum, ...r }) => ({ ...r, accuracy: accSum / r.games }))
    .sort((a, b) => b.games - a.games);
}
