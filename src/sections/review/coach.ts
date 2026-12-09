// Coach: genera las frases que explican cada jugada en el modo Revisión.
import { Chess, Move } from "chess.js";
import { MoveClassification } from "@/types/enums";
import { LineEval, PositionEval } from "@/types/eval";
import {
  formatUciPv,
  getMaterialDifference,
  getLineEvalLabel,
  uciMoveParams,
} from "@/lib/chess";
import { getLineWinPercentage } from "@/lib/engine/helpers/winPercentage";

export interface ClassInfo {
  label: string;
  verb: string; // "<jugada> es ..."
  color: string;
}

export const CLASS_INFO: Record<MoveClassification, ClassInfo> = {
  [MoveClassification.Splendid]: { label: "Brillante", verb: "es brillante", color: "#26c2a3" },
  [MoveClassification.Perfect]: { label: "Genial", verb: "es genial", color: "#749bbf" },
  [MoveClassification.Best]: { label: "Mejor", verb: "es la mejor", color: "#81b64c" },
  [MoveClassification.Excellent]: { label: "Excelente", verb: "es excelente", color: "#81b64c" },
  [MoveClassification.Okay]: { label: "Buena", verb: "es buena", color: "#95b776" },
  [MoveClassification.Opening]: { label: "Teoría", verb: "es teoría", color: "#d5a47d" },
  [MoveClassification.Forced]: { label: "Forzada", verb: "es forzada", color: "#97a09b" },
  [MoveClassification.Inaccuracy]: { label: "Imprecisión", verb: "es una imprecisión", color: "#f7c631" },
  [MoveClassification.Mistake]: { label: "Error", verb: "es un error", color: "#ffa459" },
  [MoveClassification.Miss]: { label: "Fallo", verb: "es un fallo", color: "#ff7769" },
  [MoveClassification.Blunder]: { label: "Error grave", verb: "es un error grave", color: "#fa412d" },
};

export const SUMMARY_ORDER: MoveClassification[] = [
  MoveClassification.Splendid,
  MoveClassification.Perfect,
  MoveClassification.Best,
  MoveClassification.Excellent,
  MoveClassification.Okay,
  MoveClassification.Opening,
  MoveClassification.Inaccuracy,
  MoveClassification.Mistake,
  MoveClassification.Miss,
  MoveClassification.Blunder,
];

export const GOOD_CLASSES = [
  MoveClassification.Splendid,
  MoveClassification.Perfect,
  MoveClassification.Best,
  MoveClassification.Excellent,
  MoveClassification.Opening,
  MoveClassification.Forced,
];
export const RETRY_CLASSES = [
  MoveClassification.Inaccuracy,
  MoveClassification.Mistake,
  MoveClassification.Miss,
  MoveClassification.Blunder,
];

const PIECE = { p: "peón", n: "caballo", b: "alfil", r: "torre", q: "dama", k: "rey" } as const;
const withArticle = (t: keyof typeof PIECE) =>
  `${t === "q" || t === "r" ? "la" : "el"} ${PIECE[t]}`;

const lostLabel = (v: number) =>
  v >= 8 ? "la dama" : v >= 5 ? "una torre" : v >= 3 ? "una pieza" : v >= 2 ? "dos peones" : "un peón";

export const evalLabel = (line?: Pick<LineEval, "cp" | "mate">) => {
  if (!line) return "0.00";
  if (line.mate !== undefined && line.mate !== 0)
    return `${line.mate > 0 ? "" : "-"}M${Math.abs(line.mate)}`;
  return getLineEvalLabel(line);
};

/** Aplica una línea UCI sobre una posición; devuelve los movimientos jugados. */
export const playUciLine = (fen: string, uci: string[], max = 99): Move[] => {
  const chess = new Chess(fen);
  const moves: Move[] = [];
  for (const u of formatUciPv(fen, uci).slice(0, max)) {
    try {
      moves.push(chess.move(uciMoveParams(u)));
    } catch {
      break;
    }
  }
  return moves;
};

export const lineToSan = (fen: string, uci: string[], max = 10): string[] =>
  playUciLine(fen, uci, max).map((m) => m.san);

/** Texto tipo "12. Nf3 Nc6 13. Bb5" a partir de una posición y SANs. */
export const numberedLine = (fen: string, sans: string[]): string => {
  const parts = fen.split(" ");
  let num = Number(parts[5]) || 1;
  let white = parts[1] === "w";
  return sans
    .map((san, i) => {
      const prefix = white ? `${num}. ` : i === 0 ? `${num}... ` : "";
      if (!white) num++;
      white = !white;
      return prefix + san;
    })
    .join(" ");
};

const materialFor = (fen: string, side: "w" | "b") => {
  const d = getMaterialDifference(fen);
  return side === "w" ? d : -d;
};

const materialAfterLine = (fen: string, uci: string[], plies: number, side: "w" | "b") => {
  const moves = playUciLine(fen, uci, plies);
  const last = moves.at(-1)?.after ?? fen;
  return materialFor(last, side);
};

const winFor = (pos: PositionEval | undefined, side: "w" | "b") => {
  const line = pos?.lines?.[0];
  if (!line) return 50;
  const w = getLineWinPercentage(line);
  return side === "w" ? w : 100 - w;
};

const mateFor = (pos: PositionEval | undefined, side: "w" | "b") => {
  const m = pos?.lines?.[0]?.mate;
  if (m === undefined || m === 0) return undefined;
  const mine = side === "w" ? m : -m;
  return mine; // >0: mate a favor en N, <0: nos dan mate en N
};

/** Si la respuesta del rival captura una pieza que no se recupera enseguida. */
const hangingCapture = (fenAfter: string, pv: string[], side: "w" | "b") => {
  const moves = playUciLine(fenAfter, pv, 2);
  const reply = moves[0];
  if (!reply?.captured || reply.captured === "p") return undefined;
  const base = materialFor(fenAfter, side);
  const after2 = materialFor(moves.at(-1)!.after, side);
  if (base - after2 < 2) return undefined;
  return { reply, piece: reply.captured as keyof typeof PIECE };
};

export interface MoveContext {
  move: Move; // jugada k (historia verbose)
  before: PositionEval | undefined; // posición k-1
  after: PositionEval | undefined; // posición k
}

/** Frase principal: por qué la jugada recibió su clasificación. */
export function explainMove({ move, before, after }: MoveContext): string {
  const side = move.color;
  const cls = after?.moveClassification;
  const afterChess = new Chess(move.after);
  if (afterChess.isCheckmate()) return "¡Jaque mate! Bien jugado.";
  if (afterChess.isStalemate()) return "Ahogado: la partida termina en tablas.";
  if (afterChess.isThreefoldRepetition()) return "Repetición de posición: la partida es tablas.";

  const bestUci = before?.bestMove ?? before?.lines?.[0]?.pv?.[0];
  const bestSan = bestUci ? lineToSan(move.before, [bestUci], 1)[0] : undefined;

  switch (cls) {
    case MoveClassification.Opening:
      return after?.opening
        ? `Jugada de teoría: ${after.opening}.`
        : "Una jugada conocida de la teoría de aperturas.";
    case MoveClassification.Forced:
      return "Era la única jugada posible.";
    case MoveClassification.Splendid:
      return "¡Un sacrificio! Entregas material a cambio de una gran posición.";
    case MoveClassification.Perfect:
      return "La única jugada que mantiene tu posición. Las demás eran claramente peores.";
  }

  const mateBefore = mateFor(before, side);
  const mateAfter = mateFor(after, side);
  const winBefore = winFor(before, side);
  const winAfter = winFor(after, side);
  const pvAfter = after?.lines?.[0]?.pv ?? [];
  const pvBest = before?.lines?.[0]?.pv ?? [];
  const matNow = materialFor(move.after, side);
  const lost = matNow - materialAfterLine(move.after, pvAfter, 6, side);
  const matBefore = materialFor(move.before, side);
  const couldWin = materialAfterLine(move.before, pvBest, 7, side) - matBefore;

  if (cls === MoveClassification.Best || cls === MoveClassification.Excellent || cls === MoveClassification.Okay) {
    const parts: string[] = [];
    if (mateAfter && mateAfter > 0) parts.push(`Vas camino al mate en ${mateAfter}.`);
    else if (move.san.includes("+")) parts.push("Das jaque y mantienes la iniciativa.");
    else if (move.captured) parts.push(`Capturas ${withArticle(move.captured)}.`);
    else if (move.flags.includes("k") || move.flags.includes("q")) parts.push("Enrocas y pones tu rey a salvo.");
    else if (cls === MoveClassification.Best) parts.push("La jugada que recomienda el motor.");
    else parts.push("Una jugada sólida.");
    if (cls !== MoveClassification.Best && bestSan) parts.push(`La mejor era ${bestSan}.`);
    return parts.join(" ");
  }

  // Jugadas malas
  if (mateAfter && mateAfter < 0) return `Esto permite mate en ${-mateAfter}.`;
  if (mateBefore && mateBefore > 0 && !(mateAfter && mateAfter > 0))
    return `Había mate en ${mateBefore} y se escapa.`;
  if (cls === MoveClassification.Miss) {
    if (couldWin >= 2) return `Tu rival se equivocó y podías ganar ${lostLabel(couldWin)}.`;
    return "Tu rival se equivocó y no lo aprovechaste.";
  }
  if (winBefore >= 85 && winAfter <= 60) return "Tenías la partida ganada y se te escapa la ventaja.";
  const hang = hangingCapture(move.after, pvAfter, side);
  if (hang) return `Esto deja ${withArticle(hang.piece)} sin defensa: tu rival lo captura con ${hang.reply.san}.`;
  if (lost >= 1) return `Así pierdes ${lostLabel(lost)}.`;
  if (couldWin >= 2 && cls !== MoveClassification.Inaccuracy)
    return `Había una jugada que ganaba ${lostLabel(couldWin)}.`;
  if (cls === MoveClassification.Inaccuracy) return "Hay una jugada más precisa.";
  return "Esto empeora bastante tu posición.";
}

/** Explicación de la mejor jugada (botón "Mejor"). */
export function explainBest(fenBefore: string, before: PositionEval | undefined): {
  san?: string;
  text: string;
} {
  const pv = before?.lines?.[0]?.pv ?? [];
  if (!pv.length) return { text: "No hay una jugada mejor que mostrar." };
  const moves = playUciLine(fenBefore, pv, 8);
  const first = moves[0];
  if (!first) return { text: "No hay una jugada mejor que mostrar." };
  const side = first.color;
  const mate = mateFor(before, side);
  const gain = materialAfterLine(fenBefore, pv, 7, side) - materialFor(fenBefore, side);
  let text: string;
  if (mate && mate > 0) text = `Fuerza mate en ${mate}.`;
  else if (gain >= 2) text = `Gana ${lostLabel(gain)}.`;
  else if (first.san.includes("+")) text = "Ataca al rey y gana la iniciativa.";
  else if (first.captured) text = `Captura ${withArticle(first.captured)} con ventaja.`;
  else text = "Mejora tu posición y mantiene la presión.";
  return { san: first.san, text };
}

/** Explicación de lo que pasa después de la jugada (botón "Explicar"). */
export function explainContinuation({ move, before, after }: MoveContext): string {
  const pv = after?.lines?.[0]?.pv ?? [];
  if (!pv.length) return "No hay continuación que mostrar.";
  const side = move.color;
  const cls = after?.moveClassification;
  const moves = playUciLine(move.after, pv, 6);
  const reply = moves[0];
  if (!reply) return "No hay continuación que mostrar.";
  const lost = materialFor(move.after, side) - materialAfterLine(move.after, pv, 6, side);
  const mate = mateFor(after, side);
  const bad = cls && RETRY_CLASSES.includes(cls);

  if (mate && mate < 0) return `Tu rival responde ${reply.san} y tiene mate en ${-mate}.`;
  if (mate && mate > 0) return `Después de ${reply.san}, tienes mate en ${mate}.`;
  if (bad) {
    const hang = hangingCapture(move.after, pv, side);
    if (hang) return `Tu rival responde ${reply.san} y gana ${withArticle(hang.piece)}.`;
    if (lost >= 1)
      return `Tu rival responde ${reply.san} y gana ${lostLabel(lost)}.`;
    return `Tu rival responde ${reply.san} y su posición mejora.`;
  }
  const gain = -lost;
  if (gain >= 2) return `La idea: tras ${reply.san}, ganas ${lostLabel(gain)}.`;
  void before;
  return `Lo esperado es ${reply.san}, y la partida sigue equilibrada para ti.`;
}

export function summaryMessage(positions: PositionEval[]): string {
  const cls = positions.map((p) => p.moveClassification);
  const count = (c: MoveClassification) => cls.filter((x) => x === c).length;
  if (count(MoveClassification.Splendid)) return "¡Hubo una jugada brillante en esta partida! Vamos a verla.";
  if (count(MoveClassification.Miss) >= 2) return "Hubo varias oportunidades para ganar. Vamos a encontrarlas.";
  if (count(MoveClassification.Blunder) >= 3) return "Partida movida, con errores graves de ambos lados. De cada uno se aprende.";
  if (count(MoveClassification.Perfect) >= 2) return "Encontraste jugadas clave en momentos difíciles. ¡Bien jugado!";
  return "Repasemos juntos las jugadas más importantes de la partida.";
}
