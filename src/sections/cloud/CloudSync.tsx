import { useEffect, useRef } from "react";
import { useSetAtom } from "jotai";
import { cloudSyncAtom, useGameDatabase } from "@/hooks/useGameDatabase";
import {
  fetchCloudGame,
  fetchCloudIndex,
  fetchLiveGamesAfter,
  setStoredChessComUser,
} from "@/lib/cloudGames";

/**
 * Trae al historial de este dispositivo las partidas que GitHub ya analizó,
 * para verlas también en el celular sin volver a analizarlas.
 */
export default function CloudSync() {
  const { isReady, syncCloudGames, importLiveGames } = useGameDatabase();
  const setProgress = useSetAtom(cloudSyncAtom);
  const started = useRef(false);

  useEffect(() => {
    if (!isReady || started.current) return;
    started.current = true;
    (async () => {
      const index = await fetchCloudIndex();
      if (!index) return;
      setStoredChessComUser(index.username);
      const total = index.games.length;
      setProgress({ done: 0, total });
      await syncCloudGames(index.games, fetchCloudGame, (done) =>
        setProgress({ done, total })
      );
      setProgress(null);
      // GitHub analiza cada pocas horas: las partidas jugadas desde la última
      // corrida se traen directo de Chess.com para que salgan en el historial.
      const newest = index.games.reduce(
        (max, g) => Math.max(max, g.endTime),
        0
      );
      const known = new Set(index.games.map((g) => g.id));
      const live = await fetchLiveGamesAfter(index.username, newest);
      await importLiveGames(live.filter((g) => !known.has(g.id)));
    })();
  }, [isReady, syncCloudGames, importLiveGames, setProgress]);

  return null;
}
