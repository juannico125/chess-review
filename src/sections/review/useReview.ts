import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { useRouter } from "next/router";
import { Chess, Move } from "chess.js";
import {
  boardAtom,
  currentPositionAtom,
  gameAtom,
  gameEvalAtom,
} from "@/sections/analysis/states";
import { formatUciPv, uciMoveParams } from "@/lib/chess";
import { playSoundFromMove } from "@/lib/sounds";
import { reviewAtom, ReviewState } from "./states";
import { GOOD_CLASSES } from "./coach";

/** Datos derivados + acciones del modo Revisión. */
export function useReview() {
  const [state, setState] = useAtom(reviewAtom);
  const game = useAtomValue(gameAtom);
  const gameEval = useAtomValue(gameEvalAtom);
  const board = useAtomValue(boardAtom);

  const history = useMemo(() => game.history({ verbose: true }), [game]);
  const total = history.length;
  const positions = useMemo(() => gameEval?.positions ?? [], [gameEval]);

  const k = Math.min(Math.max(state.k, 0), total);
  const move: Move | undefined = k > 0 ? history[k - 1] : undefined;
  const before = k > 0 ? positions[k - 1] : undefined;
  const after = positions[k];

  const bestLine = useMemo(
    () => (move && before?.lines?.[0]?.pv ? formatUciPv(move.before, before.lines[0].pv) : []),
    [move, before]
  );
  const afterLine = useMemo(
    () => (move && after?.lines?.[0]?.pv ? formatUciPv(move.after, after.lines[0].pv) : []),
    [move, after]
  );

  const lineLen = Math.min(6, state.sub === "best" ? bestLine.length : afterLine.length);
  const playedUci = move ? move.from + move.to + (move.promotion ?? "") : "";
  const playedIsBest = !!bestLine[0] && bestLine[0] === playedUci;

  /** El usuario movió piezas por su cuenta en modo "move". */
  const isExploring = useMemo(() => {
    if (state.mode !== "review" || state.sub !== "move") return false;
    const b = board.history();
    const g = game.history().slice(0, k);
    return b.length !== g.length || b.some((san, i) => san !== g[i]);
  }, [board, game, k, state.mode, state.sub]);

  const update = useCallback(
    (patch: Partial<ReviewState>) => setState((s) => ({ ...s, ...patch })),
    [setState]
  );

  const goTo = useCallback(
    (n: number) =>
      setState((s) => ({
        ...s,
        mode: "review",
        sub: "move",
        k: Math.min(Math.max(n, 0), total),
        step: 1,
        retry: "waiting",
        nonce: s.nonce + 1,
      })),
    [setState, total]
  );

  const actions = useMemo(
    () => ({
      goTo,
      next: () => goTo(k + 1),
      prev: () => goTo(k - 1),
      startReview: () => goTo(Math.max(1, Math.min(k || 1, total))),
      toSummary: () => update({ mode: "summary", sub: "move" }),
      toAnalysis: () => update({ mode: "off", sub: "move" }),
      showBest: () => update({ sub: "best", step: 1, retry: "waiting" }),
      showExplain: () => update({ sub: "explain", step: 1, retry: "waiting" }),
      startRetry: () =>
        setState((s) => ({ ...s, sub: "retry", retry: "waiting", nonce: s.nonce + 1 })),
      backToMove: () =>
        setState((s) => ({ ...s, sub: "move", step: 1, retry: "waiting", nonce: s.nonce + 1 })),
      setStep: (step: number) => update({ step: Math.max(1, Math.min(lineLen || 1, step)) }),
    }),
    [goTo, k, total, update, setState, lineLen]
  );

  return {
    state,
    game,
    gameEval,
    history,
    total,
    positions,
    k,
    move,
    before,
    after,
    bestLine,
    afterLine,
    playedIsBest,
    isExploring,
    lineLen,
    actions,
  };
}

/**
 * Se monta una sola vez en la página: coloca el tablero según el estado de la
 * revisión, evalúa los intentos de "Reintentar" y entra al resumen al terminar
 * un análisis.
 */
export function useReviewSync() {
  const review = useReview();
  const { state, game, gameEval, positions, k, bestLine, actions } = review;
  const gamePgn = useMemo(() => game.pgn(), [game]);
  const hasEval = !!gameEval;
  const setState = useSetAtom(reviewAtom);
  const setBoard = useSetAtom(boardAtom);
  const board = useAtomValue(boardAtom);
  const current = useAtomValue(currentPositionAtom);
  const router = useRouter();
  const moveParam = Number(router.query.move);

  // Al terminar un análisis (o abrir uno guardado) se muestra el resumen
  const lastEvalRef = useRef<unknown>(undefined);
  useEffect(() => {
    if (gameEval === lastEvalRef.current) return;
    lastEvalRef.current = gameEval;
    setState((s) =>
      gameEval
        ? moveParam > 0
          ? // Enlace directo a una jugada (desde Estadísticas o Entrenar)
            { ...s, mode: "review", sub: "move", k: moveParam, step: 1, retry: "waiting", nonce: s.nonce + 1 }
          : { ...s, mode: "summary", sub: "move", k: 1, step: 1, retry: "waiting" }
        : { ...s, mode: "off" }
    );
  }, [gameEval, setState, moveParam]);

  // Tablero que la revisión colocó (para no confundirlo con uno anterior)
  const builtRef = useRef<{ nonce: number; board: Chess; seen: boolean } | null>(null);

  // Coloca el tablero en la posición que corresponde
  useEffect(() => {
    if (!hasEval || state.mode !== "review") return;
    let base = k;
    let line: string[] = [];
    if (state.sub === "best") {
      base = k - 1;
      line = (positions[k - 1]?.lines?.[0]?.pv ?? []).slice(0, state.step);
    } else if (state.sub === "explain") {
      line = (positions[k]?.lines?.[0]?.pv ?? []).slice(0, state.step);
    } else if (state.sub === "retry") {
      base = k - 1;
    }
    const b = new Chess();
    b.loadPgn(gamePgn);
    while (b.history().length > Math.max(base, 0)) b.undo();
    let last: Move | null = null;
    for (const u of formatUciPv(b.fen(), line)) {
      try {
        last = b.move(uciMoveParams(u));
      } catch {
        break;
      }
    }
    if (!last) last = b.history({ verbose: true }).at(-1) ?? null;
    builtRef.current = { nonce: state.nonce, board: b, seen: false };
    setBoard(b);
    if (last && state.sub !== "retry") playSoundFromMove(last);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.mode, state.sub, state.k, state.step, state.nonce, gamePgn, hasEval]);

  // Evalúa el intento en "Reintentar"
  useEffect(() => {
    if (state.mode !== "review" || state.sub !== "retry") return;
    if (state.retry === "correct" || state.retry === "good" || state.retry === "wrong") return;
    const built = builtRef.current;
    if (!built || built.nonce !== state.nonce) return;
    if (board === built.board) {
      built.seen = true;
      return;
    }
    if (!built.seen) return;
    const h = board.history({ verbose: true });
    if (h.length !== k) return;
    const um = h[k - 1];
    const uci = um.from + um.to + (um.promotion ?? "");
    if (bestLine[0] && uci === bestLine[0]) {
      setState((s) => ({ ...s, retry: "correct" }));
      return;
    }
    const sameMove =
      current.lastMove?.from === um.from && current.lastMove?.to === um.to;
    const cls = sameMove ? current.eval?.moveClassification : undefined;
    if (!cls) {
      if (state.retry !== "thinking") setState((s) => ({ ...s, retry: "thinking" }));
      return;
    }
    setState((s) => ({ ...s, retry: GOOD_CLASSES.includes(cls) ? "good" : "wrong" }));
  }, [board, current, state.mode, state.sub, state.retry, k, bestLine, setState]);

  // Tras un intento fallido, vuelve a poner la posición
  useEffect(() => {
    if (state.sub !== "retry" || state.retry !== "wrong") return;
    const t = setTimeout(
      () => setState((s) => ({ ...s, retry: "waiting", nonce: s.nonce + 1 })),
      1400
    );
    return () => clearTimeout(t);
  }, [state.sub, state.retry, setState]);

  // Flechas del teclado
  useEffect(() => {
    if (state.mode !== "review") return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "ArrowRight") {
        e.preventDefault();
        if (state.sub === "best" || state.sub === "explain") {
          actions.setStep(state.step + 1);
        } else actions.next();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        if ((state.sub === "best" || state.sub === "explain") && state.step > 1) {
          actions.setStep(state.step - 1);
        } else actions.prev();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [state.mode, state.sub, state.step, actions]);

  return review;
}
