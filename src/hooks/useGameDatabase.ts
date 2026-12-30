import { formatGameToDatabase, getGameFromPgn } from "@/lib/chess";
import { CloudGame, LiveGameMeta } from "@/lib/cloudGames";
import { GameEval } from "@/types/eval";
import { Game } from "@/types/game";
import { Chess } from "chess.js";
import { openDB, DBSchema, IDBPDatabase } from "idb";
import { atom, useAtom } from "jotai";
import { useRouter } from "next/router";
import { useCallback, useEffect, useState } from "react";

interface GameDatabaseSchema extends DBSchema {
  games: {
    value: Game;
    key: number;
  };
}

const gamesAtom = atom<Game[]>([]);
// Las importaciones se hacen de una en una para no duplicar partidas
let importLock: Promise<unknown> = Promise.resolve();
const withLock = <T>(fn: () => Promise<T>): Promise<T> => {
  const run = importLock.then(fn);
  importLock = run.catch(() => undefined);
  return run;
};
/** Progreso de la sincronización con las partidas analizadas en GitHub. */
export const cloudSyncAtom = atom<{ done: number; total: number } | null>(null);

// Partidas de Chess.com que borraste: la sincronización no las vuelve a traer
const DELETED_KEY = "deleted-cloud-ids";
const getDeletedCloudIds = (): Set<string> => {
  try {
    return new Set(
      JSON.parse(localStorage.getItem(DELETED_KEY) ?? "[]") as string[]
    );
  } catch {
    return new Set();
  }
};
const rememberDeletedCloudId = (id: string) => {
  try {
    const ids = getDeletedCloudIds();
    ids.add(id);
    localStorage.setItem(DELETED_KEY, JSON.stringify([...ids]));
  } catch {
    /* sin almacenamiento */
  }
};
const fetchGamesAtom = atom<boolean>(false);
// Partidas de GitHub ya guardadas en esta sesión (evita duplicados entre
// la carga automática de la última partida y la sincronización)
const importedCloudIds = new Set<string>();

export const useGameDatabase = (shouldFetchGames?: boolean) => {
  const [db, setDb] = useState<IDBPDatabase<GameDatabaseSchema> | null>(null);
  const [games, setGames] = useAtom(gamesAtom);
  const [fetchGames, setFetchGames] = useAtom(fetchGamesAtom);
  const [gameFromUrl, setGameFromUrl] = useState<Game | undefined>(undefined);

  useEffect(() => {
    if (shouldFetchGames !== undefined) {
      setFetchGames(shouldFetchGames);
    }
  }, [shouldFetchGames, setFetchGames]);

  useEffect(() => {
    const initDatabase = async () => {
      const db = await openDB<GameDatabaseSchema>("games", 1, {
        upgrade(db) {
          db.createObjectStore("games", { keyPath: "id", autoIncrement: true });
        },
      });
      setDb(db);
    };

    initDatabase();
  }, []);

  const loadGames = useCallback(async () => {
    if (db && fetchGames) {
      const games = await db.getAll("games");
      setGames(games);
    }
  }, [db, fetchGames, setGames]);

  useEffect(() => {
    loadGames();
  }, [loadGames]);

  const addGame = useCallback(
    async (game: Chess) => {
      if (!db) throw new Error("Database not initialized");

      const gameToAdd = { ...formatGameToDatabase(game), savedAt: Date.now() };
      const gameId = await db.add("games", gameToAdd as Game);

      loadGames();

      return gameId;
    },
    [db, loadGames]
  );

  const setGameEval = useCallback(
    async (gameId: number, evaluation: GameEval) => {
      if (!db) throw new Error("Database not initialized");

      const game = await db.get("games", gameId);
      if (!game) throw new Error("Game not found");

      await db.put("games", { ...game, eval: evaluation });

      loadGames();
    },
    [db, loadGames]
  );

  // Busca en el historial una partida con exactamente las mismas jugadas
  const findGameIdByMoves = useCallback(
    async (game: Chess) => {
      if (!db) return undefined;
      const moves = game.history().join(" ");
      if (!moves) return undefined;
      const allGames = await db.getAll("games");
      const match = allGames.find((g) => {
        try {
          const saved = new Chess();
          saved.loadPgn(g.pgn);
          return saved.history().join(" ") === moves;
        } catch {
          return false;
        }
      });
      return match?.id;
    },
    [db]
  );

  /** Guarda en el historial una partida pre-analizada (sin duplicar). */
  const importCloudGame = useCallback(
    (cloud: CloudGame, endTime?: number): Promise<number | undefined> =>
      withLock(() => importCloudGameNow(cloud, endTime)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [db]
  );

  const importCloudGameNow = useCallback(
    async (cloud: CloudGame, endTime?: number): Promise<number | undefined> => {
      if (!db) return undefined;
      const all = await db.getAll("games");
      const byCloud = all.find((g) => g.cloudId === cloud.id);
      importedCloudIds.add(cloud.id);
      if (byCloud) {
        if (!byCloud.eval)
          await db.put("games", { ...byCloud, eval: cloud.eval });
        return byCloud.id;
      }
      const chess = getGameFromPgn(cloud.pgn);
      const moves = chess.history().join(" ");
      const byMoves = all.find((g) => {
        try {
          return getGameFromPgn(g.pgn).history().join(" ") === moves;
        } catch {
          return false;
        }
      });
      if (byMoves) {
        await db.put("games", {
          ...byMoves,
          cloudId: cloud.id,
          eval: byMoves.eval ?? cloud.eval,
        });
        return byMoves.id;
      }
      const toAdd = {
        ...formatGameToDatabase(chess),
        eval: cloud.eval,
        cloudId: cloud.id,
        savedAt: endTime ? endTime * 1000 : Date.now(),
      };
      return db.add("games", toAdd as Game);
    },
    [db]
  );

  /**
   * Sincroniza muchas partidas de una vez: lee el historial por partida (sin
   * volver a interpretar todos los PGN) y refresca la lista cada 10 partidas.
   */
  const syncCloudGames = useCallback(
    async (
      metas: {
        id: string;
        endTime: number;
        chesscomAccuracy?: GameEval["chesscomAccuracy"];
      }[],
      fetchGame: (id: string) => Promise<CloudGame | null>,
      onProgress: (done: number) => void
    ) => {
      if (!db) return 0;
      let moveKeys: Map<string, Game> | null = null;
      let added = 0;
      let done = 0;
      // Lee el historial UNA vez (antes se leía entero por cada partida)
      const known = new Set<string>();
      const metaById = new Map(metas.map((m) => [m.id, m]));
      let patched = 0;
      // Partidas traídas de Chess.com antes de que GitHub las analizara
      const needEval: Game[] = [];
      for (const g of await db.getAll("games")) {
        if (!g.cloudId) continue;
        known.add(g.cloudId);
        if (!g.eval && metaById.has(g.cloudId)) needEval.push(g);
        // Añade la precisión de Chess.com a partidas que ya estaban guardadas
        const cc = metaById.get(g.cloudId)?.chesscomAccuracy;
        if (cc && g.eval && !g.eval.chesscomAccuracy) {
          await db.put("games", {
            ...g,
            eval: { ...g.eval, chesscomAccuracy: cc },
          });
          patched++;
        }
      }
      for (const g of needEval) {
        const cloud = await fetchGame(g.cloudId!);
        if (!cloud?.eval) continue;
        await withLock(async () => {
          const current = await db.get("games", g.id);
          if (current && !current.eval)
            await db.put("games", { ...current, eval: cloud.eval });
        });
        patched++;
      }
      const deleted = getDeletedCloudIds();
      const pending = metas.filter(
        (m) => !known.has(m.id) && !deleted.has(m.id)
      );
      if (!pending.length) {
        onProgress(metas.length);
        if (patched) await loadGames();
        return 0;
      }
      done = metas.length - pending.length;
      onProgress(done);
      for (const meta of pending) {
        done++;
        const cloud = await fetchGame(meta.id);
        if (!cloud) {
          onProgress(done);
          continue;
        }
        await withLock(async () => {
          if (importedCloudIds.has(meta.id)) return;
          if (!moveKeys) {
            // Se arma una sola vez: las partidas pegadas a mano, por jugadas
            moveKeys = new Map();
            for (const g of await db.getAll("games")) {
              if (g.cloudId) continue;
              try {
                moveKeys.set(getGameFromPgn(g.pgn).history().join(" "), g);
              } catch {
                /* PGN inválido */
              }
            }
          }
          const chess = getGameFromPgn(cloud.pgn);
          const existing = moveKeys.get(chess.history().join(" "));
          if (existing) {
            await db.put("games", {
              ...existing,
              cloudId: cloud.id,
              eval: existing.eval ?? cloud.eval,
            });
            moveKeys.delete(chess.history().join(" "));
          } else {
            await db.add("games", {
              ...formatGameToDatabase(chess),
              eval: cloud.eval,
              cloudId: cloud.id,
              savedAt: meta.endTime * 1000,
            } as Game);
          }
          importedCloudIds.add(meta.id);
          added++;
        });
        onProgress(done);
        if (added && added % 25 === 0) await loadGames();
      }
      await loadGames();
      return added;
    },
    [db, loadGames]
  );

  /**
   * Guarda en el historial, sin analizar, las partidas de Chess.com que GitHub
   * aún no procesó. Se analizan al abrirlas, o les llega el análisis de GitHub
   * en una sincronización posterior.
   */
  const importLiveGames = useCallback(
    (live: LiveGameMeta[]): Promise<number> =>
      withLock(async () => {
        if (!db || !live.length) return 0;
        const all = await db.getAll("games");
        const known = new Set(all.map((g) => g.cloudId).filter(Boolean));
        const deleted = getDeletedCloudIds();
        const todo = live.filter(
          (g) =>
            !known.has(g.id) &&
            !deleted.has(g.id) &&
            !importedCloudIds.has(g.id)
        );
        if (!todo.length) return 0;
        // Partidas ya guardadas a mano (p. ej. la última, analizada en el navegador)
        const byMoves = new Map<string, Game>();
        for (const g of all) {
          if (g.cloudId) continue;
          try {
            byMoves.set(getGameFromPgn(g.pgn).history().join(" "), g);
          } catch {
            /* PGN inválido */
          }
        }
        let added = 0;
        for (const g of todo) {
          let chess: Chess;
          try {
            chess = getGameFromPgn(g.pgn);
          } catch {
            continue;
          }
          const key = chess.history().join(" ");
          const existing = byMoves.get(key);
          if (existing) {
            await db.put("games", {
              ...existing,
              cloudId: g.id,
              savedAt: existing.savedAt ?? g.endTime * 1000,
            });
            byMoves.delete(key);
          } else {
            await db.add("games", {
              ...formatGameToDatabase(chess),
              cloudId: g.id,
              savedAt: g.endTime * 1000,
            } as Game);
          }
          importedCloudIds.add(g.id);
          added++;
        }
        await loadGames();
        return added;
      }),
    [db, loadGames]
  );

  const hasCloudGame = useCallback(
    async (cloudId: string) => {
      if (!db) return false;
      const all = await db.getAll("games");
      return all.some((g) => g.cloudId === cloudId);
    },
    [db]
  );

  const getGame = useCallback(
    async (gameId: number) => {
      if (!db) return undefined;

      return db.get("games", gameId);
    },
    [db]
  );

  const deleteGame = useCallback(
    async (gameId: number) => {
      if (!db) throw new Error("Database not initialized");

      const game = await db.get("games", gameId);
      if (game?.cloudId) rememberDeletedCloudId(game.cloudId);
      await db.delete("games", gameId);

      loadGames();
    },
    [db, loadGames]
  );

  const router = useRouter();
  const { gameId } = router.query;

  useEffect(() => {
    switch (typeof gameId) {
      case "string":
        getGame(parseInt(gameId)).then((game) => {
          setGameFromUrl(game);
        });
        break;
      default:
        setGameFromUrl(undefined);
    }
  }, [gameId, setGameFromUrl, getGame]);

  const isReady = db !== null;

  return {
    addGame,
    setGameEval,
    findGameIdByMoves,
    importCloudGame,
    syncCloudGames,
    importLiveGames,
    hasCloudGame,
    reloadGames: loadGames,
    getGame,
    deleteGame,
    games,
    isReady,
    gameFromUrl,
  };
};
