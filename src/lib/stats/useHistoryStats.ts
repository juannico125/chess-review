// Calcula las estadísticas sin congelar la página: usa la caché guardada en el
// dispositivo y calcula solo las partidas nuevas, por tandas.
import { useEffect, useState } from "react";
import { openDB } from "idb";
import { Game } from "@/types/game";
import {
  analyzeGameStats,
  GameStats,
  memoryStatsCache,
  statsCacheKey,
} from "./analyzeHistory";

interface CacheRow {
  key: string;
  data: GameStats | null;
}

const dbPromise = () =>
  openDB("stats-cache", 1, {
    upgrade(db) {
      db.createObjectStore("games");
    },
  });

let diskLoaded: Promise<void> | null = null;

/** Carga una vez por sesión lo que ya se calculó en visitas anteriores. */
const loadDiskCache = () => {
  if (!diskLoaded) {
    diskLoaded = (async () => {
      try {
        const db = await dbPromise();
        const tx = db.transaction("games", "readonly");
        const [keys, rows] = await Promise.all([
          tx.store.getAllKeys(),
          tx.store.getAll() as Promise<CacheRow[]>,
        ]);
        keys.forEach((k, i) => {
          if (!memoryStatsCache.has(k as number))
            memoryStatsCache.set(k as number, rows[i]);
        });
      } catch {
        /* sin IndexedDB: se calcula en memoria */
      }
    })();
  }
  return diskLoaded;
};

const saveToDisk = async (entries: [number, CacheRow][]) => {
  if (!entries.length) return;
  try {
    const db = await dbPromise();
    const tx = db.transaction("games", "readwrite");
    await Promise.all([
      ...entries.map(([id, row]) => tx.store.put(row, id)),
      tx.done,
    ]);
  } catch {
    /* sin espacio: no pasa nada, se recalcula la próxima vez */
  }
};

const nextFrame = () => new Promise((r) => setTimeout(r, 0));

export interface StatsProgress {
  done: number;
  total: number;
}

/**
 * Estadísticas por partida de todo el historial. Mientras calcula partidas
 * nuevas devuelve el progreso; la página sigue respondiendo.
 */
export function useHistoryStats(games: Game[], username: string) {
  const [per, setPer] = useState<GameStats[] | undefined>(undefined);
  const [progress, setProgress] = useState<StatsProgress | null>(null);

  useEffect(() => {
    if (!username) return;
    let cancelled = false;
    (async () => {
      await loadDiskCache();
      if (cancelled) return;
      const missing = games.filter((g) => {
        const hit = memoryStatsCache.get(g.id);
        return !hit || hit.key !== statsCacheKey(g, username);
      });
      const fresh: [number, CacheRow][] = [];
      if (missing.length) {
        setProgress({ done: 0, total: missing.length });
        let slice = performance.now();
        for (let i = 0; i < missing.length; i++) {
          const g = missing[i];
          const row = {
            key: statsCacheKey(g, username),
            data: analyzeGameStats(g, username),
          };
          memoryStatsCache.set(g.id, row);
          fresh.push([g.id, row]);
          // Cede el control cada ~40 ms para que la página no se congele
          if (performance.now() - slice > 40) {
            setProgress({ done: i + 1, total: missing.length });
            await nextFrame();
            if (cancelled) {
              saveToDisk(fresh);
              return;
            }
            slice = performance.now();
          }
        }
        setProgress(null);
      }
      const list: GameStats[] = [];
      for (const g of games) {
        const d = memoryStatsCache.get(g.id)?.data;
        if (d) list.push(d);
      }
      setPer(list);
      saveToDisk(fresh);
    })();
    return () => {
      cancelled = true;
    };
  }, [games, username]);

  return { per, progress };
}
