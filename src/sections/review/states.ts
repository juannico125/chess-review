import { atom } from "jotai";

export type ReviewMode = "off" | "summary" | "review";
export type ReviewSub = "move" | "best" | "explain" | "retry";
export type RetryResult = "waiting" | "thinking" | "correct" | "good" | "wrong";

export interface ReviewState {
  mode: ReviewMode;
  sub: ReviewSub;
  /** Jugada de la partida que se está revisando (1 = primera jugada). */
  k: number;
  /** Paso dentro de la línea mostrada (Mejor / Explicar). */
  step: number;
  retry: RetryResult;
  /** Cambia para forzar que el tablero vuelva a la posición de la revisión. */
  nonce: number;
}

export const reviewAtom = atom<ReviewState>({
  mode: "off",
  sub: "move",
  k: 1,
  step: 1,
  retry: "waiting",
  nonce: 0,
});
