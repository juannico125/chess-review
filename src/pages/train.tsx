import { Box, Button, Paper, Stack, Typography } from "@mui/material";
import { Icon } from "@iconify/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/router";
import { useAtomValue } from "jotai";
import { Chess, Square } from "chess.js";
import { Chessboard } from "react-chessboard";
import { Arrow, CustomPieces } from "react-chessboard/dist/chessboard/types";
import { PageTitle } from "@/components/pageTitle";
import SyncBanner from "@/sections/cloud/SyncBanner";
import { useGameDatabase } from "@/hooks/useGameDatabase";
import { getStoredChessComUser } from "@/lib/cloudGames";
import { aggregateStats, MistakeExample } from "@/lib/stats/analyzeHistory";
import { useHistoryStats } from "@/lib/stats/useHistoryStats";
import { pieceSetAtom } from "@/components/board/states";
import { playSoundFromMove, playIllegalMoveSound } from "@/lib/sounds";
import { MoveClassification } from "@/types/enums";
import CoachRow, { ClassIcon } from "@/sections/review/CoachRow";
import {
  CLASS_INFO,
  explainBest,
  MISTAKE_LABELS,
} from "@/sections/review/coach";
import { bigGreen } from "@/sections/review/ReviewSummary";

// ---- Repetición espaciada (cajas de Leitner) ----
interface Card {
  box: number;
  due: number;
  seen: number;
  solved: number;
}
const DAY = 24 * 3600 * 1000;
const INTERVALS = [0, 1 * DAY, 3 * DAY, 7 * DAY, 21 * DAY, 60 * DAY];
const STORE = "train-srs-v1";
const loadCards = (): Record<string, Card> => {
  try {
    return JSON.parse(localStorage.getItem(STORE) ?? "{}");
  } catch {
    return {};
  }
};
const saveCards = (c: Record<string, Card>) => {
  try {
    localStorage.setItem(STORE, JSON.stringify(c));
  } catch {
    /* sin almacenamiento */
  }
};
const idOf = (m: MistakeExample) => `${m.gameId}-${m.ply}`;

// ---- Tope diario: ejercicios nuevos por día (los repasos no tienen tope) ----
const DAILY_NEW = 15;
const TODAY_STORE = "train-today-v1";
interface Today {
  day: string;
  solved: number;
  newSeen: number;
  extra: number;
}
const todayKey = () => new Date().toLocaleDateString("en-CA");
const loadToday = (): Today => {
  try {
    const t = JSON.parse(
      localStorage.getItem(TODAY_STORE) ?? "null"
    ) as Today | null;
    if (t && t.day === todayKey()) return t;
  } catch {
    /* sin almacenamiento */
  }
  return { day: todayKey(), solved: 0, newSeen: 0, extra: 0 };
};
const saveToday = (t: Today) => {
  try {
    localStorage.setItem(TODAY_STORE, JSON.stringify(t));
  } catch {
    /* sin almacenamiento */
  }
};
const SERIOUS = [
  MoveClassification.Mistake,
  MoveClassification.Miss,
  MoveClassification.Blunder,
];

type Status = "solve" | "correct" | "wrong" | "shown";

const PIECES = [
  "wP",
  "wN",
  "wB",
  "wR",
  "wQ",
  "wK",
  "bP",
  "bN",
  "bB",
  "bR",
  "bQ",
  "bK",
] as const;

export default function TrainPage() {
  const router = useRouter();
  const { games } = useGameDatabase(true);
  const pieceSet = useAtomValue(pieceSetAtom);
  const [username, setUsername] = useState("");
  const [cards, setCards] = useState<Record<string, Card>>({});
  const [current, setCurrent] = useState<MistakeExample | null>(null);
  const [fen, setFen] = useState<string>("");
  const [status, setStatus] = useState<Status>("solve");
  const [tries, setTries] = useState(0);
  const [hint, setHint] = useState(false);
  const [selected, setSelected] = useState<Square | null>(null);
  const [today, setTodayState] = useState<Today>(() => ({
    day: "",
    solved: 0,
    newSeen: 0,
    extra: 0,
  }));
  const setToday = (fn: (t: Today) => Today) =>
    setTodayState((t) => {
      const next = fn(
        t.day === todayKey()
          ? t
          : { day: todayKey(), solved: 0, newSeen: 0, extra: 0 }
      );
      saveToday(next);
      return next;
    });
  const solvedToday = today.solved;
  const newLeft = Math.max(0, DAILY_NEW + today.extra - today.newSeen);
  const [picked, setPicked] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(360);

  useEffect(() => {
    setUsername(getStoredChessComUser());
    setCards(loadCards());
    setTodayState(loadToday());
  }, []);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() =>
      setWidth(Math.min(el.clientWidth, 560))
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, [current]);

  const { per } = useHistoryStats(games, username);
  const puzzles = useMemo(() => {
    if (!username || !per) return [];
    return aggregateStats(per, username)
      .mistakes.filter((m) => SERIOUS.includes(m.cls) && m.goodUcis.length > 0)
      .reverse(); // los más recientes primero
  }, [per, username]);

  const pickNext = useCallback(
    (exclude?: string) => {
      const now = Date.now();
      const due = puzzles.filter((p) => {
        const c = cards[idOf(p)];
        if (idOf(p) === exclude) return false;
        // Los nuevos, solo hasta el tope del día
        if (!c) return newLeft > 0;
        return c.due <= now;
      });
      const weight = (m: MistakeExample) =>
        m.cls === MoveClassification.Blunder
          ? 0
          : m.cls === MoveClassification.Miss
            ? 1
            : 2;
      due.sort(
        (a, b) =>
          (cards[idOf(a)]?.box ?? -1) - (cards[idOf(b)]?.box ?? -1) ||
          weight(a) - weight(b)
      );
      const next = due[0] ?? null;
      setCurrent(next);
      setFen(next?.fenBefore ?? "");
      setStatus("solve");
      setTries(0);
      setHint(false);
      setSelected(null);
      setPicked(true);
    },
    [puzzles, cards, newLeft]
  );

  // Tras «Hacer 10 más», busca el siguiente con el nuevo tope
  useEffect(() => {
    if (today.extra > 0 && !current && puzzles.length) pickNext();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [today.extra]);

  useEffect(() => {
    if (!current && puzzles.length) pickNext();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [puzzles.length]);

  const grade = (ok: boolean) => {
    if (!current) return;
    const id = idOf(current);
    const prev = cards[id] ?? { box: 0, due: 0, seen: 0, solved: 0 };
    if (!cards[id]) setToday((t) => ({ ...t, newSeen: t.newSeen + 1 }));
    const box = ok ? Math.min(prev.box + 1, INTERVALS.length - 1) : 0;
    const next = {
      ...cards,
      [id]: {
        box,
        due: Date.now() + (ok ? INTERVALS[box] : 0),
        seen: prev.seen + 1,
        solved: prev.solved + (ok ? 1 : 0),
      },
    };
    setCards(next);
    saveCards(next);
  };

  const onDrop = (from: Square, to: Square, piece: string): boolean => {
    if (!current || status === "correct" || status === "shown") return false;
    const chess = new Chess(fen);
    const promotion =
      piece[1]?.toLowerCase() === "p" && (to[1] === "8" || to[1] === "1")
        ? "q"
        : undefined;
    let mv;
    try {
      mv = chess.move({ from, to, promotion });
    } catch {
      playIllegalMoveSound();
      return false;
    }
    const uci = from + to + (mv.promotion ?? "");
    playSoundFromMove(mv);
    if (current.goodUcis.includes(uci)) {
      setFen(chess.fen());
      setStatus("correct");
      if (tries === 0) setToday((t) => ({ ...t, solved: t.solved + 1 }));
      grade(tries === 0);
      return true;
    }
    setFen(chess.fen());
    setStatus("wrong");
    setTries((t) => t + 1);
    setTimeout(() => {
      setFen(current.fenBefore);
      setStatus("solve");
    }, 900);
    return true;
  };

  // Tocar pieza y luego casilla (más cómodo en el celular)
  const onSquareClick = (square: Square) => {
    if (!current || status !== "solve") return;
    const chess = new Chess(fen);
    const piece = chess.get(square);
    if (selected) {
      const legal = chess
        .moves({ square: selected, verbose: true })
        .some((m) => m.to === square);
      if (legal) {
        const p = chess.get(selected);
        setSelected(null);
        onDrop(selected, square, `${p?.color}${p?.type.toUpperCase()}`);
        return;
      }
    }
    setSelected(piece && piece.color === chess.turn() ? square : null);
  };

  const showSolution = () => {
    if (!current?.bestUci) return;
    const chess = new Chess(current.fenBefore);
    try {
      const mv = chess.move({
        from: current.bestUci.slice(0, 2) as Square,
        to: current.bestUci.slice(2, 4) as Square,
        promotion: current.bestUci[4] || undefined,
      });
      playSoundFromMove(mv);
    } catch {
      /* jugada no válida */
    }
    setFen(chess.fen());
    setStatus("shown");
    grade(false);
  };

  const customPieces: CustomPieces = useMemo(() => {
    const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
    return Object.fromEntries(
      PIECES.map((p) => [
        p,
        ({ squareWidth }: { squareWidth: number }) => (
          <Box
            width={squareWidth}
            height={squareWidth}
            sx={{
              backgroundImage: `url(${base}/piece/${pieceSet}/${p}.svg)`,
              backgroundSize: "contain",
            }}
          />
        ),
      ])
    ) as CustomPieces;
  }, [pieceSet]);

  const side = current?.side ?? "w";
  const sideLabel = side === "w" ? "las blancas" : "las negras";
  const best = current
    ? explainBest(current.fenBefore, current.beforeEval)
    : undefined;
  const arrows: Arrow[] =
    current?.bestUci && (status === "shown" || (hint && status === "solve"))
      ? status === "shown"
        ? [
            [
              current.bestUci.slice(0, 2) as Square,
              current.bestUci.slice(2, 4) as Square,
              "#81b64c",
            ],
          ]
        : []
      : [];
  const hintSquare: Record<string, React.CSSProperties> = {
    ...(hint && current?.bestUci && status === "solve"
      ? {
          [current.bestUci.slice(0, 2)]: {
            boxShadow: "inset 0 0 0 4px #f7c631",
          },
        }
      : {}),
    ...(selected
      ? { [selected]: { backgroundColor: "rgba(255, 255, 51, 0.5)" } }
      : {}),
    ...(selected
      ? Object.fromEntries(
          new Chess(fen).moves({ square: selected, verbose: true }).map((m) => [
            m.to,
            {
              background:
                "radial-gradient(circle, rgba(0,0,0,.18) 22%, transparent 24%)",
            },
          ])
        )
      : {}),
  };

  const reviewsDue = puzzles.filter(
    (p) => cards[idOf(p)] && cards[idOf(p)].due <= Date.now()
  ).length;
  const newCount = puzzles.filter((p) => !cards[idOf(p)]).length;
  const dueCount = reviewsDue + Math.min(newLeft, newCount);
  const mastered = puzzles.filter(
    (p) => (cards[idOf(p)]?.box ?? 0) >= 3
  ).length;

  return (
    <Box
      maxWidth={600}
      mx="auto"
      mt={{ xs: 1, md: 3 }}
      px={{ xs: 0.5, sm: 2 }}
      pb={4}
    >
      <PageTitle title="Entrenar con tus errores" />
      <Stack
        direction="row"
        justifyContent="space-between"
        alignItems="baseline"
        mb={1.5}
      >
        <Typography variant="h5" fontWeight={900}>
          Entrenar
        </Typography>
        <Typography color="text.secondary" fontSize="0.9rem">
          {solvedToday} hoy · {mastered}/{puzzles.length} dominados
        </Typography>
      </Stack>

      <Box mb={1.5}>
        <SyncBanner />
      </Box>
      {username && !per ? (
        <Paper sx={{ p: 3, borderRadius: "12px", backgroundColor: "#262522" }}>
          <Typography fontWeight={800}>Preparando tus ejercicios…</Typography>
        </Paper>
      ) : !username || puzzles.length === 0 ? (
        <Paper sx={{ p: 3, borderRadius: "12px", backgroundColor: "#262522" }}>
          <Typography fontWeight={800}>
            {username
              ? "Todavía no hay ejercicios: aparecen cuando tus partidas analizadas tienen errores."
              : "Abre «Mis estadísticas» y escribe tu usuario de Chess.com para crear tus ejercicios."}
          </Typography>
        </Paper>
      ) : !current && !picked ? null : !current ? (
        <Paper
          sx={{
            p: 3,
            borderRadius: "12px",
            backgroundColor: "#262522",
            textAlign: "center",
          }}
        >
          <Icon icon="mdi:party-popper" width={44} color="#81b64c" />
          <Typography fontWeight={900} fontSize="1.2rem" mt={1}>
            ¡Terminaste los ejercicios de hoy!
          </Typography>
          <Typography color="text.secondary" mt={0.5}>
            Los que fallaste volverán pronto; los que acertaste, en unos días.
          </Typography>
          {newCount > 0 && (
            <Button
              variant="contained"
              onClick={() => {
                setToday((t) => ({ ...t, extra: t.extra + 10 }));
                setPicked(false);
              }}
              sx={{ ...bigGreen, mt: 2, px: 3 }}
            >
              Hacer 10 más
            </Button>
          )}
        </Paper>
      ) : (
        <Stack spacing={1.5}>
          {status === "solve" && (
            <CoachRow
              icon={<Icon icon="mdi:target" width={26} color="#5d9139" />}
              title={`Encuentra la mejor jugada para ${sideLabel}`}
            >
              En tu partida contra {current.opponent} jugaste {current.san} (
              {CLASS_INFO[current.cls].label.toLowerCase()}).{" "}
              {tries > 0
                ? "Esa no es. Inténtalo otra vez."
                : current.category === "positional"
                  ? "Busca la jugada que mejora tu posición."
                  : `Tema: ${MISTAKE_LABELS[current.category].title.toLowerCase()}.`}
            </CoachRow>
          )}
          {status === "wrong" && (
            <CoachRow icon={<ClassIcon cls="mistake" />} title="No es esa">
              Inténtalo otra vez.
            </CoachRow>
          )}
          {status === "correct" && (
            <CoachRow
              icon={<ClassIcon cls="best" />}
              title={tries === 0 ? "¡Correcto a la primera!" : "¡Correcto!"}
            >
              {best?.text}
            </CoachRow>
          )}
          {status === "shown" && (
            <CoachRow
              icon={<ClassIcon cls="best" />}
              title={`La solución era ${best?.san ?? ""}`}
            >
              {best?.text} Este ejercicio volverá a salir pronto.
            </CoachRow>
          )}

          <Box ref={boxRef} width="100%" display="flex" justifyContent="center">
            <Chessboard
              id="train-board"
              position={fen}
              onPieceDrop={(f, t, p) => {
                setSelected(null);
                return onDrop(f, t, p);
              }}
              onSquareClick={onSquareClick}
              boardWidth={width}
              boardOrientation={side === "w" ? "white" : "black"}
              customArrows={arrows}
              customSquareStyles={hintSquare}
              customPieces={customPieces}
              customDarkSquareStyle={{ backgroundColor: "#739552" }}
              customLightSquareStyle={{ backgroundColor: "#ebecd0" }}
              customBoardStyle={{
                borderRadius: "4px",
                boxShadow: "0 2px 10px rgba(0,0,0,.5)",
              }}
              arePiecesDraggable={status === "solve"}
              animationDuration={200}
            />
          </Box>

          <Stack direction="row" spacing={1}>
            {status === "solve" || status === "wrong" ? (
              <>
                <Button
                  onClick={() => setHint(true)}
                  disabled={hint}
                  startIcon={<Icon icon="mdi:lightbulb-on-outline" />}
                  sx={{ flex: 1, color: "#c3c2c1", fontWeight: 800 }}
                >
                  Pista
                </Button>
                <Button
                  onClick={showSolution}
                  startIcon={<Icon icon="mdi:eye-outline" />}
                  sx={{ flex: 1, color: "#c3c2c1", fontWeight: 800 }}
                >
                  Solución
                </Button>
              </>
            ) : (
              <Button
                onClick={() =>
                  router.push({
                    pathname: "/",
                    query: { gameId: current.gameId, move: current.ply },
                  })
                }
                startIcon={<Icon icon="mdi:magnify" />}
                sx={{ flex: 1, color: "#c3c2c1", fontWeight: 800 }}
              >
                Ver en la partida
              </Button>
            )}
            <Button
              variant="contained"
              onClick={() => pickNext(idOf(current))}
              sx={{ ...bigGreen, flex: 1.3, fontSize: "1.3rem", py: 1.2 }}
            >
              {status === "correct" || status === "shown"
                ? "Siguiente"
                : "Saltar"}
            </Button>
          </Stack>
          <Typography
            color="text.secondary"
            fontSize="0.85rem"
            textAlign="center"
          >
            {dueCount} pendientes hoy (máximo {DAILY_NEW + today.extra} nuevos
            al día) · {puzzles.length} ejercicios en total, sacados de tus
            partidas
          </Typography>
        </Stack>
      )}
    </Box>
  );
}
