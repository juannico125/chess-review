import { useEffect, useRef } from "react";
import { useSetAtom } from "jotai";
import { cloudSyncAtom, useGameDatabase } from "@/hooks/useGameDatabase";
import { fetchCloudGame, fetchCloudIndex, setStoredChessComUser } from "@/lib/cloudGames";

/**
 * Trae al historial de este dispositivo las partidas que GitHub ya analizó,
 * para verlas también en el celular sin volver a analizarlas.
 */
export default function CloudSync() {
  const { isReady, syncCloudGames } = useGameDatabase();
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
      await syncCloudGames(index.games, fetchCloudGame, (done) => setProgress({ done, total }));
      setProgress(null);
    })();
  }, [isReady, syncCloudGames, setProgress]);

  return null;
}
