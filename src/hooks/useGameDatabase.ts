import { formatGameToDatabase, getGameFromPgn } from "@/lib/chess";
import { CloudGame } from "@/lib/cloudGames";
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
const fetchGamesAtom = atom<boolean>(false);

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
    (cloud: CloudGame, endTime?: number): Promise<number | undefined> => {
      const run = importLock.then(() => importCloudGameNow(cloud, endTime));
      importLock = run.catch(() => undefined);
      return run;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [db]
  );

  const importCloudGameNow = useCallback(
    async (cloud: CloudGame, endTime?: number): Promise<number | undefined> => {
      if (!db) return undefined;
      const all = await db.getAll("games");
      const byCloud = all.find((g) => g.cloudId === cloud.id);
      if (byCloud) {
        if (!byCloud.eval) await db.put("games", { ...byCloud, eval: cloud.eval });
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
        await db.put("games", { ...byMoves, cloudId: cloud.id, eval: byMoves.eval ?? cloud.eval });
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
    hasCloudGame,
    reloadGames: loadGames,
    getGame,
    deleteGame,
    games,
    isReady,
    gameFromUrl,
  };
};
