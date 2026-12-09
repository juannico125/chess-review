// Detección de motivos tácticos y posicionales de una jugada (para el coach).
import { Chess, Color, Move, PieceSymbol, Square } from "chess.js";

export const VAL: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
export const NAME: Record<PieceSymbol, string> = {
  p: "peón",
  n: "caballo",
  b: "alfil",
  r: "torre",
  q: "dama",
  k: "rey",
};
export const art = (t: PieceSymbol) => (t === "q" || t === "r" ? "la" : "el");
export const the = (t: PieceSymbol) => `${art(t)} ${NAME[t]}`;
export const attacked = (t: PieceSymbol) => (t === "q" || t === "r" ? "atacada" : "atacado");
export const theOn = (t: PieceSymbol, sq: string) =>
  t === "k" ? the(t) : `${the(t)} de ${sq}`;

const FILES = "abcdefgh";
const opp = (c: Color): Color => (c === "w" ? "b" : "w");

interface Placed {
  sq: Square;
  type: PieceSymbol;
  color: Color;
}

const allPieces = (chess: Chess): Placed[] =>
  chess
    .board()
    .flat()
    .filter((p): p is NonNullable<typeof p> => !!p)
    .map((p) => ({ sq: p.square, type: p.type, color: p.color }));

const lowestAttacker = (chess: Chess, sq: Square, by: Color) => {
  let min = Infinity;
  for (const a of chess.attackers(sq, by)) {
    const p = chess.get(a);
    if (p) min = Math.min(min, VAL[p.type]);
  }
  return min;
};

/** Pieza en peligro: atacada y sin defensa, o atacada por algo de menor valor. */
export const isHanging = (chess: Chess, sq: Square, owner: Color) => {
  const p = chess.get(sq);
  if (!p || p.type === "k") return false;
  const low = lowestAttacker(chess, sq, opp(owner));
  if (low === Infinity) return false;
  const defended = chess.attackers(sq, owner).length > 0;
  return !defended || low < VAL[p.type];
};

/** Piezas enemigas que la pieza en `from` ataca. */
const targetsOf = (chess: Chess, from: Square, color: Color) =>
  allPieces(chess).filter(
    (p) => p.color === opp(color) && chess.attackers(p.sq, color).includes(from)
  );

const DIRS: Record<string, [number, number][]> = {
  b: [[1, 1], [1, -1], [-1, 1], [-1, -1]],
  r: [[1, 0], [-1, 0], [0, 1], [0, -1]],
  q: [[1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]],
};

/** Clavada: la pieza en `from` clava una pieza enemiga contra otra más valiosa. */
const findPin = (chess: Chess, from: Square, type: PieceSymbol, color: Color) => {
  const dirs = DIRS[type];
  if (!dirs) return undefined;
  const f0 = FILES.indexOf(from[0]);
  const r0 = Number(from[1]);
  for (const [df, dr] of dirs) {
    let first: Placed | undefined;
    for (let i = 1; i < 8; i++) {
      const f = f0 + df * i;
      const r = r0 + dr * i;
      if (f < 0 || f > 7 || r < 1 || r > 8) break;
      const sq = `${FILES[f]}${r}` as Square;
      const p = chess.get(sq);
      if (!p) continue;
      if (p.color === color) break;
      if (!first) {
        first = { sq, type: p.type, color: p.color };
        continue;
      }
      const meaningful =
        first.type !== "p" && (p.type === "k" || p.type === "q" || (p.type === "r" && VAL[first.type] <= 3));
      if (meaningful && VAL[p.type] > VAL[first.type] && first.type !== "k") {
        return { pinned: first, behind: { sq, type: p.type, color: p.color } };
      }
      break;
    }
  }
  return undefined;
};

export interface Motifs {
  mate: boolean;
  check: boolean;
  discoveredCheck: boolean;
  doubleCheck: boolean;
  capture?: PieceSymbol;
  recapture: boolean;
  fork?: Placed[];
  pin?: { pinned: Placed; behind: Placed };
  threat?: Placed;
  discoveredThreat?: Placed;
  escapes?: PieceSymbol;
  hangs?: Placed; // deja una pieza propia en peligro
  castles?: "corto" | "largo";
  develops: boolean;
  center: boolean;
  promotion?: PieceSymbol;
  passedPush: boolean;
  piece: PieceSymbol;
  to: Square;
}

const isPassed = (chess: Chess, sq: Square, color: Color) => {
  const f = FILES.indexOf(sq[0]);
  const r = Number(sq[1]);
  for (const p of allPieces(chess)) {
    if (p.type !== "p" || p.color === color) continue;
    const pf = FILES.indexOf(p.sq[0]);
    const pr = Number(p.sq[1]);
    if (Math.abs(pf - f) > 1) continue;
    if (color === "w" ? pr > r : pr < r) return false;
  }
  return true;
};

/** Analiza una jugada ya hecha (move.before → move.after). */
export function analyzeMove(move: Move, prevMove?: Move): Motifs {
  const before = new Chess(move.before);
  const after = new Chess(move.after);
  const me = move.color;
  const them = opp(me);
  const piece = move.promotion ?? move.piece;

  const m: Motifs = {
    mate: after.isCheckmate(),
    check: after.inCheck(),
    discoveredCheck: false,
    doubleCheck: false,
    recapture: false,
    develops: false,
    center: false,
    passedPush: false,
    piece,
    to: move.to,
  };

  if (move.captured) {
    m.capture = move.captured;
    m.recapture = !!prevMove?.captured && prevMove.to === move.to;
  }
  if (move.flags.includes("k")) m.castles = "corto";
  if (move.flags.includes("q")) m.castles = "largo";
  if (move.promotion) m.promotion = move.promotion;

  // Jaque descubierto / doble
  if (m.check) {
    const kingSq = allPieces(after).find((p) => p.type === "k" && p.color === them)?.sq;
    if (kingSq) {
      const checkers = after.attackers(kingSq, me);
      const byMoved = checkers.includes(move.to);
      if (checkers.length > 1) m.doubleCheck = true;
      else if (!byMoved) m.discoveredCheck = true;
    }
  }

  // Horquilla: ataca dos o más piezas valiosas a la vez
  const targets = targetsOf(after, move.to, me).filter(
    (t) =>
      t.type !== "p" &&
      (t.type === "k" ||
      VAL[t.type] > VAL[piece] ||
      after.attackers(t.sq, them).length === 0)
  );
  const movedSafe = !isHanging(after, move.to, me);
  if (targets.length >= 2 && (movedSafe || targets.some((t) => t.type === "k"))) {
    m.fork = targets.sort((a, b) => VAL[b.type] - VAL[a.type]).slice(0, 2);
  }

  // Clavada
  if (!m.fork && !m.check) {
    const pin = findPin(after, move.to, piece, me);
    if (pin) m.pin = pin;
  }

  // Amenaza simple sobre una pieza valiosa o indefensa
  if (!m.fork && !m.check) {
    const t = targetsOf(after, move.to, me)
      .filter((t) => t.type !== "k" && (VAL[t.type] > VAL[piece] || after.attackers(t.sq, them).length === 0))
      .filter((t) => t.type !== "p")
      .sort((a, b) => VAL[b.type] - VAL[a.type])[0];
    if (t && movedSafe) m.threat = t;
  }

  // Ataque descubierto: otra pieza propia ahora ataca algo valioso
  if (!m.discoveredCheck) {
    for (const p of allPieces(after)) {
      if (p.color !== them || p.type === "k" || p.type === "p") continue;
      const nowAtt = after.attackers(p.sq, me).filter((a) => a !== move.to);
      const beforeAtt = before.attackers(p.sq, me);
      const fresh = nowAtt.some((a) => !beforeAtt.includes(a));
      if (fresh && isHanging(after, p.sq, them)) {
        m.discoveredThreat = p;
        break;
      }
    }
  }

  // Salva una pieza que estaba en peligro
  if (isHanging(before, move.from, me) && !isHanging(after, move.to, me) && !move.captured) {
    m.escapes = move.piece;
  }

  // Deja una pieza propia en peligro (la movida u otra que antes estaba segura)
  for (const p of allPieces(after)) {
    if (p.color !== me || p.type === "k" || p.type === "p") continue;
    const wasSafe = p.sq === move.to || !isHanging(before, p.sq, me);
    if (wasSafe && isHanging(after, p.sq, me)) {
      if (!m.hangs || VAL[p.type] > VAL[m.hangs.type]) m.hangs = p;
    }
  }

  // Ideas de apertura
  const moveNumber = Number(move.before.split(" ")[5]) || 1;
  const backRank = me === "w" ? "1" : "8";
  if (moveNumber <= 14 && (move.piece === "n" || move.piece === "b") && move.from[1] === backRank) {
    m.develops = true;
  }
  if (["d4", "e4", "d5", "e5", "c4", "c5", "f4", "f5"].includes(move.to) && move.piece === "p" && moveNumber <= 12) {
    m.center = true;
  }
  if (move.piece === "p" && !move.promotion && isPassed(after, move.to, me)) {
    const rank = Number(move.to[1]);
    m.passedPush = me === "w" ? rank >= 5 : rank <= 4;
  }
  return m;
}

/** Frase corta con la idea principal de la jugada (o undefined). */
export function describeMotifs(m: Motifs, san: string, rival = false): string | undefined {
  if (m.mate) return "¡Jaque mate!";
  if (m.doubleCheck) return `${san} da jaque doble: el rey tiene que moverse.`;
  if (m.fork) {
    const [a, b] = m.fork;
    const who = m.piece === "n" ? "el caballo" : the(m.piece);
    return `Horquilla: ${who} ataca a la vez ${theOn(a.type, a.sq)} y ${theOn(b.type, b.sq)}.`;
  }
  if (m.discoveredCheck) return "Jaque descubierto: la pieza que se mueve abre la línea de otra.";
  if (m.check && m.capture) return `Captura ${the(m.capture)} con jaque.`;
  if (m.pin) {
    const behind = m.pin.behind.type === "k" ? "el rey" : the(m.pin.behind.type);
    return `Clava ${theOn(m.pin.pinned.type, m.pin.pinned.sq)} contra ${behind}.`;
  }
  if (m.promotion) return `Corona un peón y lo convierte en ${the(m.promotion)}.`;
  if (m.discoveredThreat)
    return `Ataque descubierto: ahora ${theOn(m.discoveredThreat.type, m.discoveredThreat.sq)} queda atacado.`;
  if (m.capture && m.recapture) return `${rival ? "Recaptura" : "Recapturas"} ${the(m.capture)}.`;
  if (m.capture) return `${rival ? "Captura" : "Capturas"} ${the(m.capture)}.`;
  if (m.escapes) return `Pone a salvo ${the(m.escapes)}, que estaba ${attacked(m.escapes)}.`;
  if (m.threat) return `Ataca ${theOn(m.threat.type, m.threat.sq)}.`;
  if (m.check) return "Da jaque y gana tiempo.";
  if (m.castles) return `Enroque ${m.castles}: el rey queda a salvo y la torre entra en juego.`;
  if (m.passedPush) return "Avanza el peón pasado hacia la coronación.";
  if (m.develops && m.center) return `Desarrolla ${the(m.piece)} y lucha por el centro.`;
  if (m.develops) return `Desarrolla ${the(m.piece)} hacia una buena casilla.`;
  if (m.center) return "Ocupa el centro con un peón.";
  return undefined;
}

/** Aplica una jugada UCI (devuelve el Move o undefined). */
export const tryUci = (fen: string, uci: string): Move | undefined => {
  try {
    return new Chess(fen).move({
      from: uci.slice(0, 2) as Square,
      to: uci.slice(2, 4) as Square,
      promotion: uci[4],
    });
  } catch {
    return undefined;
  }
};
