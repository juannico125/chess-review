import { Box, Stack, Typography } from "@mui/material";
import { Icon } from "@iconify/react";
import { useAtomValue } from "jotai";
import { useMemo } from "react";
import {
  boardAtom,
  currentPositionAtom,
  gameAtom,
} from "@/sections/analysis/states";
import { getStoredChessComUser } from "@/lib/cloudGames";
import { MoveClassification } from "@/types/enums";
import CoachRow, { ClassIcon } from "./CoachRow";
import {
  CLASS_INFO,
  evalLabel,
  explainBest,
  explainContinuation,
  explainMove,
  lineToSan,
} from "./coach";
import { useReview } from "./useReview";

const PIECE_GLYPH: Record<string, { w: string; b: string }> = {
  K: { w: "♔", b: "♚" },
  Q: { w: "♕", b: "♛" },
  R: { w: "♖", b: "♜" },
  B: { w: "♗", b: "♝" },
  N: { w: "♘", b: "♞" },
};

export function SanText({ san, color }: { san: string; color: "w" | "b" }) {
  const g = PIECE_GLYPH[san[0]];
  void color; // el glifo sólido toma el color del texto
  return (
    <span style={{ whiteSpace: "nowrap" }}>
      {g ? (
        <span style={{ fontSize: "1.12em", marginRight: 1 }}>{g.b}</span>
      ) : null}
      {g ? san.slice(1) : san}
    </span>
  );
}

/** Chips con la secuencia de jugadas (Mejor / Explicar). */
function LineChips({
  fen,
  uci,
  step,
  onStep,
}: {
  fen: string;
  uci: string[];
  step: number;
  onStep: (n: number) => void;
}) {
  const sans = useMemo(() => lineToSan(fen, uci, 6), [fen, uci]);
  const turn = fen.split(" ")[1] as "w" | "b";
  let num = Number(fen.split(" ")[5]) || 1;
  return (
    <Stack direction="row" flexWrap="wrap" useFlexGap gap={0.6} mt={1}>
      {sans.map((san, i) => {
        const color: "w" | "b" = (i % 2 === 0) === (turn === "w") ? "w" : "b";
        const label = color === "w" ? `${num}.` : i === 0 ? `${num}...` : "";
        if (color === "b") num++;
        const active = i + 1 === step;
        const done = i + 1 < step;
        return (
          <Box
            key={i}
            onClick={() => onStep(i + 1)}
            sx={{
              cursor: "pointer",
              px: 0.8,
              py: 0.2,
              borderRadius: "6px",
              fontWeight: 800,
              fontSize: "0.92rem",
              backgroundColor: active
                ? "#81b64c"
                : done
                  ? "#e3efd6"
                  : "#f0f0f0",
              color: active ? "#fff" : "#312e2b",
            }}
          >
            {label && (
              <span style={{ opacity: 0.6, marginRight: 3 }}>{label}</span>
            )}
            <SanText san={san} color={color} />
          </Box>
        );
      })}
    </Stack>
  );
}

export default function ReviewCoach({
  fixedHeight,
}: { fixedHeight?: number } = {}) {
  const {
    state,
    k,
    move,
    before,
    after,
    bestLine,
    afterLine,
    playedIsBest,
    isExploring,
    actions,
    history,
  } = useReview();
  const prevMove = k > 1 ? history[k - 2] : undefined;
  const current = useAtomValue(currentPositionAtom);
  const board = useAtomValue(boardAtom);
  const game = useAtomValue(gameAtom);
  // ¿Con qué color juegas tú en esta partida? (para hablarte a ti también en las jugadas del rival)
  const mySide = useMemo(() => {
    const me = getStoredChessComUser().trim().toLowerCase();
    if (!me) return undefined;
    const h = game.getHeaders();
    if (h.White?.toLowerCase() === me) return "w";
    if (h.Black?.toLowerCase() === me) return "b";
    return undefined;
  }, [game]);

  if (!move) {
    return (
      <CoachRow fixedHeight={fixedHeight} title="Posición inicial">
        Toca «Siguiente» para empezar la revisión.
      </CoachRow>
    );
  }

  const side = move.color === "w" ? "las blancas" : "las negras";
  const rival = mySide !== undefined && move.color !== mySide;

  if (isExploring) {
    const cls = current.eval?.moveClassification;
    const last = current.lastMove;
    return (
      <CoachRow
        fixedHeight={fixedHeight}
        icon={
          cls ? (
            <ClassIcon cls={cls} />
          ) : (
            <Icon icon="mdi:magnify" width={26} color="#5d9139" />
          )
        }
        title={
          last && cls ? (
            <>
              <SanText san={last.san} color={last.color} />{" "}
              {CLASS_INFO[cls].verb}
            </>
          ) : (
            "Explorando…"
          )
        }
        evalLabel={
          current.eval?.lines?.[0]
            ? evalLabel(current.eval.lines[0])
            : undefined
        }
      >
        Mueve las piezas libremente. Toca «Volver» para seguir con la revisión.
      </CoachRow>
    );
  }

  if (state.sub === "best") {
    const best = explainBest(move.before, before, prevMove, rival);
    return (
      <CoachRow
        fixedHeight={fixedHeight}
        icon={<ClassIcon cls={MoveClassification.Best} />}
        title={
          best.san ? (
            <>
              <SanText san={best.san} color={move.color} />{" "}
              {playedIsBest ? "es la mejor" : "era la mejor"}
            </>
          ) : (
            "Mejor jugada"
          )
        }
        evalLabel={before?.lines?.[0] ? evalLabel(before.lines[0]) : undefined}
      >
        {best.text}
        <LineChips
          fen={move.before}
          uci={bestLine}
          step={state.step}
          onStep={actions.setStep}
        />
      </CoachRow>
    );
  }

  if (state.sub === "explain") {
    return (
      <CoachRow
        fixedHeight={fixedHeight}
        icon={<Icon icon="mdi:lightbulb-on" width={28} color="#f2b72c" />}
        title={
          <>
            Explicando <SanText san={move.san} color={move.color} />
          </>
        }
        evalLabel={after?.lines?.[0] ? evalLabel(after.lines[0]) : undefined}
      >
        {explainContinuation({ move, prevMove, before, after, rival })}
        <LineChips
          fen={move.after}
          uci={afterLine}
          step={state.step}
          onStep={actions.setStep}
        />
      </CoachRow>
    );
  }

  if (state.sub === "retry") {
    const bh = board.history({ verbose: true });
    const last = bh.length === k ? bh[k - 1] : undefined;
    const map = {
      waiting: {
        icon: <Icon icon="mdi:restore" width={26} color="#5d9139" />,
        title: "Reintentar",
        text: `Encuentra una jugada mejor para ${side}.`,
      },
      thinking: {
        icon: <Icon icon="eos-icons:loading" width={26} color="#5d9139" />,
        title: "Analizando…",
        text: "Revisando tu jugada.",
      },
      correct: {
        icon: <ClassIcon cls={MoveClassification.Best} />,
        title: (
          <>
            ¡Correcto! {last && <SanText san={last.san} color={last.color} />}{" "}
            es la mejor
          </>
        ),
        text: "Encontraste la jugada que recomienda el motor.",
      },
      good: {
        icon: <ClassIcon cls={MoveClassification.Excellent} />,
        title: (
          <>
            ¡Bien! {last && <SanText san={last.san} color={last.color} />}{" "}
            también funciona
          </>
        ),
        text: "No es la del motor, pero es una buena jugada.",
      },
      wrong: {
        icon: <ClassIcon cls={MoveClassification.Mistake} />,
        title: "No es la mejor",
        text: "Inténtalo otra vez.",
      },
    }[state.retry];
    return (
      <CoachRow fixedHeight={fixedHeight} icon={map.icon} title={map.title}>
        {map.text}
      </CoachRow>
    );
  }

  const cls = after?.moveClassification;
  const info = cls ? CLASS_INFO[cls] : undefined;
  return (
    <CoachRow
      fixedHeight={fixedHeight}
      icon={cls ? <ClassIcon cls={cls} /> : undefined}
      title={
        <>
          <SanText san={move.san} color={move.color} /> {info ? info.verb : ""}
        </>
      }
      evalLabel={after?.lines?.[0] ? evalLabel(after.lines[0]) : undefined}
    >
      <Typography component="span" fontSize="inherit" fontWeight="inherit">
        {explainMove({ move, prevMove, before, after, rival })}
      </Typography>
      {k === 0 && null}
    </CoachRow>
  );
}
