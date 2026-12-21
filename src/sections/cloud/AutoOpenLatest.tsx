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
      const storedUser = getStoredChessComUser();
      type Live = Awaited<ReturnType<typeof getChessComUserRecentGames>>[number];
      const fetchLive = (user: string) =>
        Promise.race<Live | undefined>([
          getChessComUserRecentGames(user)
            // Salta las partidas abandonadas antes de la primera jugada
            .then((g) => g.find((x) => /(^|\s)1\.\s*[a-hKQRBNO]/.test(x.pgn ?? "")))
            .catch(() => undefined),
          // No hacemos esperar más de 2,5 s: si Chess.com tarda, usamos lo de GitHub
          new Promise((res) => setTimeout(() => res(undefined), 2500)),
        ]);

      const [index, liveEarly] = await Promise.all([
        fetchCloudIndex(),
        storedUser ? fetchLive(storedUser) : Promise.resolve(undefined),
      ]);
      const user = storedUser || index?.username || "";
      if (!user) return;
      // Lo más reciente en Chess.com, por si GitHub aún no lo procesó
      const live = liveEarly ?? (storedUser ? undefined : await fetchLive(user));

      const target = live
        ? index?.games.find((g) => g.id === live.id)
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
