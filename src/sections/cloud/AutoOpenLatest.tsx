import { useEffect, useRef } from "react";
import { useRouter } from "next/router";
import { useAtomValue } from "jotai";
import { gameAtom } from "@/sections/analysis/states";
import { useGameDatabase } from "@/hooks/useGameDatabase";
import { getChessComUserRecentGames } from "@/lib/chessCom";
import {
  fetchCloudGame,
  fetchCloudIndex,
  getStoredChessComUser,
} from "@/lib/cloudGames";

/**
 * Al abrir la web (una vez por sesión) carga tu última partida de Chess.com.
 * Si GitHub ya la analizó, se abre al instante; si no, se analiza aquí.
 */
export default function AutoOpenLatest() {
  const router = useRouter();
  const game = useAtomValue(gameAtom);
  const { isReady, importCloudGame } = useGameDatabase();
  const started = useRef(false);

  useEffect(() => {
    if (!router.isReady || !isReady || started.current) return;
    if (router.query.gameId || router.query.lichessGameId) return;
    if (game.history().length > 0) return;
    try {
      if (sessionStorage.getItem("auto-latest-opened")) return;
      sessionStorage.setItem("auto-latest-opened", "1");
    } catch {
      /* sin sessionStorage */
    }
    started.current = true;

    (async () => {
      const index = await fetchCloudIndex();
      const user = getStoredChessComUser() || index?.username || "";
      if (!user) return;

      // Lo más reciente en Chess.com, por si GitHub aún no lo procesó
      let live: Awaited<ReturnType<typeof getChessComUserRecentGames>>[number] | undefined;
      try {
        live = (await getChessComUserRecentGames(user))[0];
      } catch {
        live = undefined;
      }

      const target = live
        ? index?.games.find((g) => g.id === live!.id)
        : index?.games[0];

      if (target) {
        const cloud = await fetchCloudGame(target.id);
        if (cloud) {
          const id = await importCloudGame(cloud, target.endTime);
          if (id !== undefined) {
            router.replace(
              { pathname: router.pathname, query: { gameId: id } },
              undefined,
              { shallow: true, scroll: false }
            );
            return;
          }
        }
      }

      if (live?.pgn) {
        const isBlack = live.black.name.toLowerCase() === user.toLowerCase();
        window.postMessage(
          { pgn: live.pgn, orientation: isBlack ? "black" : "white" },
          window.location.origin
        );
      }
    })();
  }, [router, isReady, game, importCloudGame]);

  return null;
}
