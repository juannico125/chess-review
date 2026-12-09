import { useEffect, useRef } from "react";
import { useGameDatabase } from "@/hooks/useGameDatabase";
import { fetchCloudGame, fetchCloudIndex, setStoredChessComUser } from "@/lib/cloudGames";

/**
 * Trae al historial de este dispositivo las partidas que GitHub ya analizó,
 * para verlas también en el celular sin volver a analizarlas.
 */
export default function CloudSync() {
  const { isReady, importCloudGame, hasCloudGame, reloadGames } = useGameDatabase();
  const started = useRef(false);

  useEffect(() => {
    if (!isReady || started.current) return;
    started.current = true;
    (async () => {
      const index = await fetchCloudIndex();
      if (!index) return;
      setStoredChessComUser(index.username);
      let added = 0;
      for (const meta of index.games) {
        if (await hasCloudGame(meta.id)) continue;
        const game = await fetchCloudGame(meta.id);
        if (!game) continue;
        await importCloudGame(game, meta.endTime);
        added++;
      }
      if (added) reloadGames();
    })();
  }, [isReady, importCloudGame, hasCloudGame, reloadGames]);

  return null;
}
