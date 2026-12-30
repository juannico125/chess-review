// Partidas pre-analizadas en GitHub Actions (ver scripts/precompute.ts).
import { GameEval } from "@/types/eval";

const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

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

export interface CloudIndex {
  username: string;
  updatedAt: string;
  games: CloudGameMeta[];
}

export interface CloudGame {
  id: string;
  url?: string;
  pgn: string;
  eval: GameEval;
}

export const fetchCloudIndex = async (): Promise<CloudIndex | null> => {
  try {
    const res = await fetch(`${base}/analyses/index.json`, {
      cache: "no-cache",
    });
    if (!res.ok) return null;
    return (await res.json()) as CloudIndex;
  } catch {
    return null;
  }
};

export const fetchCloudGame = async (id: string): Promise<CloudGame | null> => {
  try {
    const res = await fetch(`${base}/analyses/${encodeURIComponent(id)}.json`);
    if (!res.ok) return null;
    return (await res.json()) as CloudGame;
  } catch {
    return null;
  }
};

/** Usuario de Chess.com guardado (el mismo que usa la ventana "Load game"). */
export const getStoredChessComUser = (): string => {
  try {
    const raw = window.localStorage.getItem("chesscom-username");
    return raw ? String(JSON.parse(raw) ?? "") : "";
  } catch {
    return "";
  }
};

export const setStoredChessComUser = (name: string) => {
  try {
    if (!getStoredChessComUser())
      window.localStorage.setItem("chesscom-username", JSON.stringify(name));
  } catch {
    /* sin almacenamiento */
  }
};

/** Partida de Chess.com que GitHub todavía no analizó. */
export interface LiveGameMeta {
  id: string;
  pgn: string;
  endTime: number;
}

const monthUrl = (user: string, d: Date) =>
  `https://api.chess.com/pub/player/${encodeURIComponent(user)}/games/${d.getUTCFullYear()}/${String(
    d.getUTCMonth() + 1
  ).padStart(2, "0")}`;

/**
 * Partidas de Chess.com terminadas después de `after` (segundos), las más
 * recientes primero. GitHub solo analiza cada pocas horas, así que estas
 * todavía no están en index.json.
 */
export const fetchLiveGamesAfter = async (
  user: string,
  after: number
): Promise<LiveGameMeta[]> => {
  const now = new Date();
  const months = [now];
  // Si lo último analizado es del mes anterior, revisa también ese mes
  const startOfMonth =
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1) / 1000;
  if (after < startOfMonth)
    months.push(
      new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1))
    );
  const out: LiveGameMeta[] = [];
  for (const m of months) {
    try {
      const res = await fetch(monthUrl(user, m));
      if (!res.ok) continue;
      const data = (await res.json()) as {
        games?: {
          uuid?: string;
          url?: string;
          pgn?: string;
          end_time?: number;
          rules?: string;
        }[];
      };
      for (const g of data.games ?? []) {
        if (!g.pgn || !g.end_time || g.end_time <= after) continue;
        if ((g.rules ?? "chess") !== "chess") continue;
        if (!/\n1\. /.test(g.pgn)) continue; // sin jugadas
        const id = g.uuid || g.url?.split("/").pop();
        if (id) out.push({ id, pgn: g.pgn, endTime: g.end_time });
      }
    } catch {
      /* sin conexión con Chess.com: se queda con lo de GitHub */
    }
  }
  return out.sort((a, b) => b.endTime - a.endTime);
};
