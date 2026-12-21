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
import { analyzeMove, describeMotifs, the, theOn, tryUci } from "./tactics";

export interface ClassInfo {
  label: string;
  verb: string; // "<jugada> es ..."
  color: string;
}

export const CLASS_INFO: Record<MoveClassification, ClassInfo> = {
  [MoveClassification.Splendid]: {
    label: "Brillante",
    verb: "es brillante",
    color: "#26c2a3",
  },
  [MoveClassification.Perfect]: {
    label: "Genial",
    verb: "es genial",
    color: "#749bbf",
  },
  [MoveClassification.Best]: {
    label: "Mejor",
    verb: "es la mejor",
    color: "#81b64c",
  },
  [MoveClassification.Excellent]: {
    label: "Excelente",
    verb: "es excelente",
    color: "#81b64c",
  },
  [MoveClassification.Okay]: {
    label: "Buena",
    verb: "es buena",
    color: "#95b776",
  },
  [MoveClassification.Opening]: {
    label: "Teoría",
    verb: "es teoría",
    color: "#d5a47d",
  },
  [MoveClassification.Forced]: {
    label: "Forzada",
    verb: "es forzada",
    color: "#97a09b",
  },
  [MoveClassification.Inaccuracy]: {
    label: "Imprecisión",
    verb: "es una imprecisión",
    color: "#f7c631",
  },
  [MoveClassification.Mistake]: {
    label: "Error",
    verb: "es un error",
    color: "#ffa459",
  },
  [MoveClassification.Miss]: {
    label: "Fallo",
    verb: "es un fallo",
    color: "#ff7769",
  },
  [MoveClassification.Blunder]: {
    label: "Error grave",
    verb: "es un error grave",
    color: "#fa412d",
  },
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

const PIECE = {
  p: "peón",
  n: "caballo",
  b: "alfil",
  r: "torre",
  q: "dama",
  k: "rey",
} as const;

const lostLabel = (v: number) =>
  v >= 8
    ? "la dama"
    : v >= 5
      ? "una torre"
      : v >= 3
        ? "una pieza"
        : v >= 2
          ? "dos peones"
          : "un peón";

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

/** Material al final de la línea, sin contar ganancias que se devuelven al instante. */
const materialAfterLine = (
  fen: string,
  uci: string[],
  plies: number,
  side: "w" | "b"
) => {
  const moves = playUciLine(fen, uci, plies);
  const base = materialFor(fen, side);
  if (!moves.length) return base;
  const last = materialFor(moves.at(-1)!.after, side) - base;
  const prev =
    moves.length > 1 ? materialFor(moves.at(-2)!.after, side) - base : last;
  const stable = Math.abs(last) <= Math.abs(prev) ? last : prev;
  return base + (Math.sign(last) === Math.sign(prev) ? stable : 0);
};

/** ¿La línea es una serie de jaques que termina en tablas? */
const isPerpetual = (fen: string, uci: string[], line?: LineEval) => {
  if (!line || line.mate !== undefined || Math.abs(line.cp ?? 99) > 30)
    return false;
  const moves = playUciLine(fen, uci, 6);
  const mine = moves.filter((_, i) => i % 2 === 0);
  return mine.length >= 2 && mine.every((m) => m.san.includes("+"));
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
  prevMove?: Move; // jugada k-1
  before: PositionEval | undefined; // posición k-1
  after: PositionEval | undefined; // posición k
  /** La jugada es de tu rival: el texto te habla a ti, no a quien movió. */
  rival?: boolean;
}

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const low = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

/** Cómo está la posición para quien movió, en palabras. */
export const standing = (win: number) =>
  win >= 97
    ? "la partida está ganada"
    : win >= 82
      ? "tienes una gran ventaja"
      : win >= 64
        ? "tienes ventaja"
        : win >= 55
          ? "estás un poco mejor"
          : win > 45
            ? "la posición está igualada"
            : win > 36
              ? "estás un poco peor"
              : win > 18
                ? "estás en desventaja"
                : win > 3
                  ? "estás en serios problemas"
                  : "la partida está perdida";

const withIdea = (lead: string, idea?: string) =>
  idea ? `${lead}: ${low(idea)}` : `${lead}.`;

const VAL_OF = (t: string) => ({ p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 })[t] ?? 0;

/**
 * Descripción de la respuesta a una jugada. Normalmente la da tu rival; si la
 * jugada que se comenta es del rival (`rival`), la respuesta es la tuya.
 */
const describeReply = (reply: Move, prev: Move, rival = false) => {
  const text = describeReplyRaw(reply, prev);
  if (!rival) return text;
  if (text.startsWith("Tu rival da mate"))
    return `Puedes dar mate con ${reply.san}.`;
  const inf: Record<string, string> = {
    clava: "clavar",
    descubre: "descubrir",
    captura: "capturar",
    ataca: "atacar",
  };
  return text
    .replace(/^Tu rival responde/, "Puedes responder")
    .replace(
      / y (clava|descubre|captura|ataca) /,
      (_, v: string) => ` y ${inf[v]} `
    );
};

const describeReplyRaw = (reply: Move, prev: Move) => {
  const m = analyzeMove(reply, prev);
  if (m.mate) return `Tu rival da mate con ${reply.san}.`;
  if (m.check && m.capture)
    return `Tu rival responde ${reply.san}, capturando ${the(m.capture)} con jaque.`;
  if (m.fork) {
    const [a, b] = m.fork;
    return `Tu rival responde ${reply.san}, una horquilla sobre ${theOn(a.type, a.sq)} y ${theOn(b.type, b.sq)}.`;
  }
  if (m.pin) {
    const behind =
      m.pin.behind.type === "k" ? "el rey" : the(m.pin.behind.type);
    return `Tu rival responde ${reply.san} y clava ${theOn(m.pin.pinned.type, m.pin.pinned.sq)} contra ${behind}.`;
  }
  if (m.discoveredCheck)
    return `Tu rival responde ${reply.san} con jaque descubierto.`;
  if (m.discoveredThreat)
    return `Tu rival responde ${reply.san} y descubre un ataque sobre ${theOn(m.discoveredThreat.type, m.discoveredThreat.sq)}.`;
  if (m.capture)
    return `Tu rival responde ${reply.san} y captura ${the(m.capture)}.`;
  if (m.threat)
    return `Tu rival responde ${reply.san} y ataca ${theOn(m.threat.type, m.threat.sq)}.`;
  if (m.check) return `Tu rival responde ${reply.san} con jaque.`;
  return `Tu rival responde ${reply.san}.`;
};

/** Frase principal: por qué la jugada recibió su clasificación. */
export function explainMove({
  move,
  prevMove,
  before,
  after,
  rival = false,
}: MoveContext): string {
  const side = move.color;
  // Cómo queda la posición contada desde tu lado (también en jugadas del rival)
  const st = (w: number) => standing(rival ? 100 - w : w);
  const R = <T>(mine: T, theirs: T) => (rival ? theirs : mine);
  const cls = after?.moveClassification;
  const afterChess = new Chess(move.after);
  if (afterChess.isCheckmate()) return "¡Jaque mate! Partida terminada.";
  if (afterChess.isStalemate())
    return "Ahogado: el rival no tiene jugadas y la partida es tablas.";
  if (afterChess.isThreefoldRepetition())
    return "La posición se repite por tercera vez: la partida termina en tablas.";

  const motifs = analyzeMove(move, prevMove);
  const idea = describeMotifs(motifs, move.san, rival);

  const bestUci = before?.bestMove ?? before?.lines?.[0]?.pv?.[0];
  const bestUciFmt = bestUci
    ? formatUciPv(move.before, [bestUci])[0]
    : undefined;
  const bestMove = bestUciFmt ? tryUci(move.before, bestUciFmt) : undefined;
  const bestSan = bestMove?.san;
  const bestIdea = bestMove
    ? describeMotifs(analyzeMove(bestMove, prevMove), bestMove.san, rival)
    : undefined;
  // Idea de la línea: la siguiente jugada propia en la línea del motor
  const bestLineMoves = playUciLine(
    move.before,
    before?.lines?.[0]?.pv ?? [],
    3
  );
  const nextOwn = bestLineMoves[2];
  const nextIdea = nextOwn
    ? describeMotifs(analyzeMove(nextOwn, bestLineMoves[1]), nextOwn.san, rival)
    : undefined;
  const followUp =
    !bestIdea && nextOwn && nextIdea
      ? ` La idea era seguir con ${nextOwn.san}: ${nextIdea.charAt(0).toLowerCase() + nextIdea.slice(1)}`
      : "";

  const winBefore = winFor(before, side);
  const winAfter = winFor(after, side);
  const mateBefore = mateFor(before, side);
  const mateAfter = mateFor(after, side);
  const pvAfter = after?.lines?.[0]?.pv ?? [];
  const pvBest = before?.lines?.[0]?.pv ?? [];
  const replyLine = playUciLine(move.after, pvAfter, 4);
  const reply = replyLine[0];
  const matNow = materialFor(move.after, side);
  const lost = matNow - materialAfterLine(move.after, pvAfter, 6, side);
  const couldWin =
    materialAfterLine(move.before, pvBest, 7, side) -
    materialFor(move.before, side);

  switch (cls) {
    case MoveClassification.Opening: {
      const name = after?.opening
        ? `Jugada de teoría (${after.opening}).`
        : "Jugada de teoría de aperturas.";
      return idea ? `${name} ${idea}` : name;
    }
    case MoveClassification.Forced:
      return "Era la única jugada legal.";
    case MoveClassification.Splendid: {
      const given = motifs.hangs?.type ?? move.piece;
      const why =
        mateAfter && mateAfter > 0
          ? `Hay mate en ${mateAfter}.`
          : isPerpetual(move.after, pvAfter.slice(1), after?.lines?.[0]) ||
              (winAfter <= 58 && winAfter >= 42 && winBefore <= 58)
            ? R(
                "A cambio consigues jaques continuos y salvas la partida.",
                "A cambio consigue jaques continuos y salva la partida."
              )
            : `A cambio, ${st(winAfter)}.`;
      return R(
        `¡Sacrificas ${the(given)}! ${why}`,
        `¡Tu rival sacrifica ${the(given)}! ${why}`
      );
    }
    case MoveClassification.Perfect: {
      if (motifs.check && isPerpetual(move.before, pvBest, before?.lines?.[0]))
        return R(
          "Jaque perpetuo: el rey rival no puede escapar de los jaques y la partida será tablas.",
          "Jaque perpetuo: tu rey no puede escapar de los jaques y la partida será tablas."
        );
      const lead =
        winAfter <= 58 && winBefore <= 58
          ? "La única jugada que mantiene el equilibrio"
          : winBefore < 45
            ? R(
                "La única jugada que te salva",
                "La única jugada que salva a tu rival"
              )
            : R(
                "La única jugada que mantiene tu ventaja",
                "La única jugada que mantiene la ventaja de tu rival"
              );
      return withIdea(lead, idea);
    }
    case MoveClassification.Best: {
      if (motifs.check && isPerpetual(move.before, pvBest, before?.lines?.[0]))
        return "Sigue el jaque perpetuo: la partida termina en tablas.";
      if (mateAfter && mateAfter > 0)
        return `${idea ? idea + " " : ""}${R("Hay", "Tu rival tiene")} mate en ${mateAfter}.`;
      return idea ?? `La jugada del motor: ${st(winAfter)}.`;
    }
    case MoveClassification.Excellent:
    case MoveClassification.Okay: {
      const first =
        idea ??
        (cls === MoveClassification.Excellent
          ? "Muy cerca de la mejor."
          : "Una jugada razonable.");
      if (!bestSan) return first;
      return `${first} ${withIdea(`La mejor era ${bestSan}`, bestIdea)}`;
    }
  }

  // ---- Jugadas malas: Imprecisión, Error, Fallo, Error grave ----
  const tail = bestSan
    ? ` ${withIdea(`Mejor era ${bestSan}`, bestIdea)}${followUp}`
    : "";

  if (mateAfter && mateAfter < 0)
    return `${R("Esto permite mate", "Esto te deja mate")} en ${-mateAfter}${reply ? `, empezando con ${reply.san}` : ""}.${tail}`;

  if (mateBefore && mateBefore > 0 && !(mateAfter && mateAfter > 0))
    return `${R("Había", "Tu rival tenía")} mate en ${mateBefore}${bestSan ? ` empezando con ${bestSan}` : ""}.`;

  if (cls === MoveClassification.Miss) {
    const lead = R(
      `Tu rival se equivocó y ${bestSan ?? "otra jugada"} lo castigaba`,
      `Te equivocaste y tu rival no lo aprovechó: ${bestSan ?? "otra jugada"} te castigaba`
    );
    if (couldWin >= 2)
      return `${lead}, ganando ${lostLabel(couldWin)}.${bestIdea ? " " + bestIdea : ""}`;
    if (bestIdea) return withIdea(lead, bestIdea);
    return `${lead}: con ella ${st(winBefore)}; ahora ${st(winAfter)}.${followUp}`;
  }

  if (motifs.hangs && reply?.to === motifs.hangs.sq)
    return R(
      `Dejas ${theOn(motifs.hangs.type, motifs.hangs.sq)} sin defensa y tu rival lo captura con ${reply.san}.${tail}`,
      `Tu rival deja ${theOn(motifs.hangs.type, motifs.hangs.sq)} sin defensa: puedes capturarlo con ${reply.san}.${tail}`
    );

  const hang = hangingCapture(move.after, pvAfter, side);
  if (hang)
    return R(
      `Esto deja ${the(hang.piece)} sin defensa: tu rival lo captura con ${hang.reply.san}.${tail}`,
      `Esto deja ${the(hang.piece)} sin defensa: puedes capturarlo con ${hang.reply.san}.${tail}`
    );

  if (reply && lost >= 1) {
    const rm = analyzeMove(reply, move);
    if (rm.capture && !rm.check && VAL_OF(rm.capture) >= lost)
      return R(
        `Tu rival responde ${reply.san} y gana ${the(rm.capture)}.${tail}`,
        `Puedes responder ${reply.san} y ganar ${the(rm.capture)}.${tail}`
      );
    const r = describeReply(reply, move, rival).replace(/\.$/, "");
    if ((winBefore - winAfter >= 25 || winAfter <= 10) && lost <= 2)
      return `${r}. Ahora ${st(winAfter)}.${tail}`;
    return `${r}. ${R("Al final, pierdes", "Al final, tu rival pierde")} ${lostLabel(lost)}.${tail}`;
  }

  if (winBefore >= 82 && winAfter <= 60)
    return `${R("Tenías la partida ganada y se te escapa", "Tu rival tenía la partida ganada y se le escapa")}: ahora ${st(winAfter)}.${tail}`;

  if (couldWin >= 2)
    return bestSan
      ? withIdea(
          R(
            `Con ${bestSan} ganabas ${lostLabel(couldWin)}`,
            `Con ${bestSan} tu rival ganaba ${lostLabel(couldWin)}`
          ),
          bestIdea
        ) + (bestIdea ? "" : followUp)
      : `Había una jugada que ganaba ${lostLabel(couldWin)}.`;

  if (reply) {
    const replyM = analyzeMove(reply, move);
    if (replyM.fork || replyM.pin || replyM.discoveredThreat || replyM.threat)
      return `${describeReply(reply, move, rival)}${tail}`;
  }

  if (cls === MoveClassification.Inaccuracy)
    return bestSan
      ? `Había algo más preciso. ${withIdea(`La mejor era ${bestSan}`, bestIdea)}${followUp}`
      : "Había algo más preciso.";

  const sb = st(winBefore);
  const sa = st(winAfter);
  if (sb === sa || (winBefore > 55 && winAfter > 55))
    return `${
      winBefore > 55
        ? R(
            "Pierdes buena parte de tu ventaja",
            "Tu rival pierde buena parte de su ventaja"
          )
        : R("Tu posición empeora", "La posición de tu rival empeora")
    }: ${sa}.${tail}`;
  return `Antes ${sb}; después de esta jugada, ${sa}.${tail}`;
}

/** Explicación de la mejor jugada (botón "Mejor"). */
export function explainBest(
  fenBefore: string,
  before: PositionEval | undefined,
  prevMove?: Move,
  rival = false
): { san?: string; text: string } {
  const pv = before?.lines?.[0]?.pv ?? [];
  if (!pv.length) return { text: "No hay una jugada mejor que mostrar." };
  const moves = playUciLine(fenBefore, pv, 8);
  const first = moves[0];
  if (!first) return { text: "No hay una jugada mejor que mostrar." };
  const side = first.color;
  const mate = mateFor(before, side);
  const gain =
    materialAfterLine(fenBefore, pv, 7, side) - materialFor(fenBefore, side);
  const idea = describeMotifs(analyzeMove(first, prevMove), first.san, rival);
  const parts: string[] = [];
  if (idea) parts.push(idea);
  else if (moves[2]) {
    const nIdea = describeMotifs(analyzeMove(moves[2], moves[1]), moves[2].san);
    if (nIdea)
      parts.push(`La idea es seguir con ${moves[2].san}: ${low(nIdea)}`);
  }
  if (first.san.includes("+") && isPerpetual(fenBefore, pv, before?.lines?.[0]))
    return {
      san: first.san,
      text: "Jaque perpetuo: la partida termina en tablas.",
    };
  if (mate && mate > 0) parts.push(`Fuerza mate en ${mate}.`);
  else if (gain >= 2)
    parts.push(
      `Al final de la línea ${rival ? "tu rival gana" : "ganas"} ${lostLabel(gain)}.`
    );
  else
    parts.push(
      `Con ella ${standing(rival ? 100 - winFor(before, side) : winFor(before, side))}.`
    );
  return { san: first.san, text: parts.join(" ") };
}

/** Explicación de lo que pasa después de la jugada (botón "Explicar"). */
export function explainContinuation({
  move,
  before,
  after,
  rival = false,
}: MoveContext): string {
  const pv = after?.lines?.[0]?.pv ?? [];
  if (!pv.length) return "No hay continuación que mostrar.";
  const side = move.color;
  const moves = playUciLine(move.after, pv, 6);
  const reply = moves[0];
  if (!reply) return "No hay continuación que mostrar.";
  const lost =
    materialFor(move.after, side) - materialAfterLine(move.after, pv, 6, side);
  const mate = mateFor(after, side);
  const parts: string[] = [describeReply(reply, move, rival)];

  const mine = moves[1];
  if (mine) {
    const idea = describeMotifs(analyzeMove(mine, reply), mine.san, rival);
    const lead = rival
      ? `Tu rival seguiría con ${mine.san}`
      : `Tu mejor respuesta es ${mine.san}`;
    parts.push(idea ? `${lead}: ${low(idea)}` : `${lead}.`);
  }
  // mate y material: >0 favorece a quien hizo la jugada comentada
  const mine2 = (n: number) => (rival ? -n : n);
  if (mate && mine2(mate) < 0)
    parts.push(`Tu rival tiene mate en ${Math.abs(mate)}.`);
  else if (mate && mine2(mate) > 0)
    parts.push(`Tienes mate en ${Math.abs(mate)}.`);
  else if (mine2(lost) >= 1)
    parts.push(`Al final de la línea pierdes ${lostLabel(Math.abs(lost))}.`);
  else if (-mine2(lost) >= 2)
    parts.push(`Al final de la línea ganas ${lostLabel(Math.abs(lost))}.`);
  else
    parts.push(
      cap(
        `${standing(rival ? 100 - winFor(after, side) : winFor(after, side))}.`
      )
    );
  void before;
  return parts.join(" ");
}

export function summaryMessage(positions: PositionEval[]): string {
  const cls = positions.map((p) => p.moveClassification);
  const count = (c: MoveClassification) => cls.filter((x) => x === c).length;
  if (count(MoveClassification.Splendid))
    return "¡Hubo una jugada brillante en esta partida! Vamos a verla.";
  if (count(MoveClassification.Miss) >= 2)
    return "Hubo varias oportunidades para ganar. Vamos a encontrarlas.";
  if (count(MoveClassification.Blunder) >= 3)
    return "Partida movida, con errores graves de ambos lados. De cada uno se aprende.";
  if (count(MoveClassification.Perfect) >= 2)
    return "Encontraste jugadas clave en momentos difíciles. ¡Bien jugado!";
  return "Repasemos juntos las jugadas más importantes de la partida.";
}

// ---------------- Categorías de error (para estadísticas) ----------------
export type MistakeCategory =
  | "hanging"
  | "fork"
  | "pin"
  | "discovered"
  | "allowsMate"
  | "missedMate"
  | "missedPunish"
  | "missedTactic"
  | "positional";

export const MISTAKE_LABELS: Record<
  MistakeCategory,
  { title: string; tip: string }
> = {
  hanging: {
    title: "Dejar piezas sin defensa",
    tip: "Antes de soltar la pieza, mira qué casillas ataca el rival.",
  },
  fork: {
    title: "Caer en horquillas",
    tip: "Revisa los saltos de caballo y los jaques dobles del rival.",
  },
  pin: {
    title: "Piezas clavadas",
    tip: "Ojo con alinear el rey o la dama con otra pieza en la misma línea.",
  },
  discovered: {
    title: "Ataques descubiertos",
    tip: "Cuando el rival mueve una pieza, mira qué línea abre.",
  },
  allowsMate: {
    title: "Permitir mate",
    tip: "Antes de cada jugada, busca los jaques que tiene el rival.",
  },
  missedMate: {
    title: "No ver un mate",
    tip: "Revisa siempre tus jaques y capturas: a veces hay mate.",
  },
  missedPunish: {
    title: "No castigar errores del rival",
    tip: "Después de cada jugada rival, pregunta: ¿qué dejó sin defender?",
  },
  missedTactic: {
    title: "No ver una táctica ganadora",
    tip: "Busca jaques, capturas y amenazas antes de jugar algo tranquilo.",
  },
  positional: {
    title: "Errores de plan o posición",
    tip: "Mejora tu peor pieza y no abras tu propio rey sin motivo.",
  },
};

/** Clasifica un error (imprecisión, error, fallo o error grave) por su causa. */
export function categorizeMistake({
  move,
  before,
  after,
}: MoveContext): MistakeCategory {
  const side = move.color;
  const cls = after?.moveClassification;
  const mateBefore = mateFor(before, side);
  const mateAfter = mateFor(after, side);
  if (mateAfter && mateAfter < 0) return "allowsMate";
  if (mateBefore && mateBefore > 0 && !(mateAfter && mateAfter > 0))
    return "missedMate";

  const pvAfter = after?.lines?.[0]?.pv ?? [];
  const reply = playUciLine(move.after, pvAfter, 1)[0];
  const motifs = analyzeMove(move);
  if (
    (motifs.hangs && reply?.to === motifs.hangs.sq) ||
    hangingCapture(move.after, pvAfter, side)
  )
    return "hanging";
  if (reply) {
    const rm = analyzeMove(reply, move);
    if (rm.fork) return "fork";
    if (rm.pin) return "pin";
    if (rm.discoveredCheck || rm.discoveredThreat) return "discovered";
  }
  if (cls === MoveClassification.Miss) return "missedPunish";
  const pvBest = before?.lines?.[0]?.pv ?? [];
  const couldWin =
    materialAfterLine(move.before, pvBest, 7, side) -
    materialFor(move.before, side);
  if (couldWin >= 2) return "missedTactic";
  const lost =
    materialFor(move.after, side) -
    materialAfterLine(move.after, pvAfter, 6, side);
  if (lost >= 2) return "hanging";
  return "positional";
}
