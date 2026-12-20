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
    const res = await fetch(`${base}/analyses/index.json`, { cache: "no-cache" });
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
    if (!getStoredChessComUser()) window.localStorage.setItem("chesscom-username", JSON.stringify(name));
  } catch {
    /* sin almacenamiento */
  }
};
