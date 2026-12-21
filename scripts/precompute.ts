/**
 * Analiza con Stockfish las últimas partidas de un usuario de Chess.com y deja
 * el resultado como JSON estático para que la web las abra al instante.
 *
 * Uso (en GitHub Actions):
 *   CHESSCOM_USER=nicologames SITE_URL=https://usuario.github.io/chess-review \
 *   OUT_DIR=public/analyses npx tsx scripts/precompute.ts
 *
 * Para probar sin internet: PGN_FILE=partida.pgn npx tsx scripts/precompute.ts
 */
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync, appendFileSync, existsSync } from "node:fs";
import { cpus } from "node:os";
import { join } from "node:path";
import { Chess } from "chess.js";
import { getEvaluateGameParams, getIsStalemate, getWhoIsCheckmated, normalizePgn } from "@/lib/chess";
import { parseEvaluationResults } from "@/lib/engine/helpers/parseResults";
import { getMovesClassification } from "@/lib/engine/helpers/moveClassification";
import { computeAccuracy } from "@/lib/engine/helpers/accuracy";
import { computeEstimatedElo } from "@/lib/engine/helpers/estimateElo";
import { EngineName } from "@/types/enums";
import { GameEval, PositionEval } from "@/types/eval";

const USER = (process.env.CHESSCOM_USER ?? "").trim().toLowerCase();
const SITE_URL = (process.env.SITE_URL ?? "").replace(/\/$/, "");
const OUT_DIR = process.env.OUT_DIR ?? "public/analyses";
// 0 = todas las partidas de la cuenta
const MAX_GAMES = Number(process.env.MAX_GAMES ?? 0);
// Cuántas partidas nuevas analizar como máximo por corrida (las más recientes
// primero); las demás se analizan en las siguientes corridas.
const MAX_NEW = Number(process.env.MAX_NEW ?? 150);
const DEPTH = Number(process.env.DEPTH ?? 16);
const MULTI_PV = 3;
const STOCKFISH = process.env.STOCKFISH ?? "/usr/games/stockfish";
const UA = { "User-Agent": "chess-review precompute (github.com/juannico125/chess-review)" };

interface ChessComGame {
  uuid?: string;
  url?: string;
  pgn?: string;
  end_time: number;
  rules?: string;
  time_class?: string;
  time_control?: string;
  white: { username: string; rating?: number; result?: string };
  black: { username: string; rating?: number; result?: string };
  accuracies?: { white: number; black: number };
}

export interface CloudGameMeta {
  id: string;
  url?: string;
  white: { name: string; rating?: number };
  black: { name: string; rating?: number };
  result?: string;
  endTime: number;
  timeClass?: string;
  timeControl?: string;
  accuracy?: { white: number; black: number };
  chesscomAccuracy?: { white: number; black: number };
}

// ---------------- Stockfish ----------------
class Engine {
  private proc = spawn(STOCKFISH);
  private buffer = "";
  private lines: string[] = [];
  private waiter: ((lines: string[]) => void) | null = null;
  private waitFor = "";

  constructor() {
    this.proc.stdout.on("data", (d: Buffer) => {
      this.buffer += d.toString();
      let i: number;
      while ((i = this.buffer.indexOf("\n")) >= 0) {
        const line = this.buffer.slice(0, i).trim();
        this.buffer = this.buffer.slice(i + 1);
        this.lines.push(line);
        if (this.waiter && line.startsWith(this.waitFor)) {
          const done = this.waiter;
          const out = this.lines;
          this.waiter = null;
          this.lines = [];
          done(out);
        }
      }
    });
  }
  send(cmds: string[], until: string): Promise<string[]> {
    return new Promise((resolve) => {
      this.lines = [];
      this.waitFor = until;
      this.waiter = resolve;
      for (const c of cmds) this.proc.stdin.write(c + "\n");
    });
  }
  async init() {
    await this.send(["uci"], "uciok");
    await this.send(
      [
        `setoption name Threads value ${Math.max(1, cpus().length)}`,
        "setoption name Hash value 256",
        `setoption name MultiPV value ${MULTI_PV}`,
        "isready",
      ],
      "readyok"
    );
  }
  quit() {
    this.proc.stdin.write("quit\n");
  }
}

async function analyzeGame(engine: Engine, pgn: string, white?: number, black?: number): Promise<GameEval> {
  const game = new Chess();
  game.loadPgn(normalizePgn(pgn));
  const { fens, uciMoves } = getEvaluateGameParams(game);
  await engine.send(["ucinewgame", "isready"], "readyok");
  const positions: PositionEval[] = [];
  for (const fen of fens) {
    const mated = getWhoIsCheckmated(fen);
    if (mated) {
      positions.push({ lines: [{ pv: [], depth: 0, multiPv: 1, mate: mated === "w" ? -1 : 1 }] });
      continue;
    }
    if (getIsStalemate(fen)) {
      positions.push({ lines: [{ pv: [], depth: 0, multiPv: 1, cp: 0 }] });
      continue;
    }
    const out = await engine.send([`position fen ${fen}`, `go depth ${DEPTH}`], "bestmove");
    positions.push(parseEvaluationResults(out, fen));
  }
  return {
    positions: getMovesClassification(positions, uciMoves, fens),
    accuracy: computeAccuracy(positions),
    estimatedElo: computeEstimatedElo(positions, white, black),
    settings: {
      engine: EngineName.Stockfish16,
      depth: DEPTH,
      multiPv: MULTI_PV,
      date: new Date().toISOString(),
    },
  };
}

// ---------------- Chess.com ----------------
async function getJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { headers: UA });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function recentGames(): Promise<ChessComGame[]> {
  const archives = await getJson<{ archives: string[] }>(
    `https://api.chess.com/pub/player/${USER}/games/archives`
  );
  const list = archives?.archives ?? [];
  const games: ChessComGame[] = [];
  for (const url of list.slice().reverse()) {
    const month = await getJson<{ games: ChessComGame[] }>(url);
    games.push(...(month?.games ?? []).filter((g) => g.pgn && (g.rules ?? "chess") === "chess"));
    if (MAX_GAMES > 0 && games.length >= MAX_GAMES) break;
  }
  const sorted = games.sort((a, b) => b.end_time - a.end_time);
  return MAX_GAMES > 0 ? sorted.slice(0, MAX_GAMES) : sorted;
}

const gameId = (g: ChessComGame) => g.uuid || g.url?.split("/").pop() || String(g.end_time);
const hasMoves = (pgn: string) => {
  try {
    const c = new Chess();
    c.loadPgn(normalizePgn(pgn));
    return c.history().length > 0;
  } catch {
    return true; // que el análisis muestre el error
  }
};
const resultOf = (pgn: string) => pgn.match(/\[Result "(.*?)"]/)?.[1];

// ---------------- Main ----------------
async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const engine = new Engine();
  await engine.init();

  // Modo prueba local con un PGN
  if (process.env.PGN_FILE) {
    const pgn = readFileSync(process.env.PGN_FILE, "utf8");
    const t = Date.now();
    const evalResult = await analyzeGame(engine, pgn, 685, 699);
    console.log(`Analizada en ${((Date.now() - t) / 1000).toFixed(1)}s`, evalResult.accuracy, evalResult.estimatedElo);
    writeFileSync(join(OUT_DIR, "test.json"), JSON.stringify({ id: "test", pgn, eval: evalResult }));
    engine.quit();
    return;
  }

  if (!USER) throw new Error("Falta CHESSCOM_USER");

  const games = await recentGames();
  console.log(`Partidas recientes de ${USER}: ${games.length}`);

  // Reutiliza lo ya publicado para no volver a analizar
  const previous = SITE_URL
    ? await getJson<{ games: CloudGameMeta[] }>(`${SITE_URL}/analyses/index.json`)
    : null;
  const prevIds = new Set((previous?.games ?? []).map((g) => g.id));
  const prevChesscom = new Map((previous?.games ?? []).map((g) => [g.id, g.chesscomAccuracy]));
  let chesscomChanged = false;

  const index: CloudGameMeta[] = [];
  let analyzed = 0;
  let pending = 0;
  let empty = 0;
  for (const g of games) {
    const id = gameId(g);
    // Partidas abandonadas antes de la primera jugada: no hay nada que analizar
    if (!hasMoves(g.pgn!)) {
      empty++;
      continue;
    }
    const file = join(OUT_DIR, `${id}.json`);
    let data: { id: string; url?: string; pgn: string; eval: GameEval } | null = null;

    if (prevIds.has(id) && SITE_URL) {
      data = await getJson(`${SITE_URL}/analyses/${id}.json`);
    } else if (existsSync(file)) {
      data = JSON.parse(readFileSync(file, "utf8"));
    }

    if (!data?.eval && analyzed >= MAX_NEW) {
      pending++;
      continue;
    }
    if (!data?.eval) {
      const t = Date.now();
      try {
        const evalResult = await analyzeGame(engine, g.pgn!, g.white.rating, g.black.rating);
        data = { id, url: g.url, pgn: g.pgn!, eval: evalResult };
        analyzed++;
        console.log(`  ✓ ${g.white.username} vs ${g.black.username} (${((Date.now() - t) / 1000).toFixed(0)}s)`);
      } catch (e) {
        console.log(`  ✗ ${id}: ${(e as Error).message}`);
        continue;
      }
    }
    // Precisión de Chess.com: aparece cuando revisas la partida allí
    if (g.accuracies) {
      data.eval.chesscomAccuracy = { white: g.accuracies.white, black: g.accuracies.black };
      if (!prevChesscom.get(id)) chesscomChanged = true;
    }
    writeFileSync(file, JSON.stringify(data));
    index.push({
      id,
      url: g.url,
      white: { name: g.white.username, rating: g.white.rating },
      black: { name: g.black.username, rating: g.black.rating },
      result: resultOf(g.pgn!),
      endTime: g.end_time,
      timeClass: g.time_class,
      timeControl: g.time_control,
      accuracy: data.eval.accuracy,
      chesscomAccuracy: data.eval.chesscomAccuracy,
    });
  }
  engine.quit();

  writeFileSync(
    join(OUT_DIR, "index.json"),
    JSON.stringify({ username: USER, updatedAt: new Date().toISOString(), games: index })
  );

  const changed =
    analyzed > 0 ||
    chesscomChanged ||
    index.length !== prevIds.size ||
    index.some((g) => !prevIds.has(g.id));
  console.log(
    `Nuevas analizadas: ${analyzed}. Pendientes para la próxima: ${pending}. Sin jugadas (omitidas): ${empty}. ¿Cambios?: ${changed}`
  );
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `changed=${changed}\n`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
