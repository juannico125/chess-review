import { Box, Button, IconButton, Stack, Typography } from "@mui/material";
import { Icon } from "@iconify/react";
import { useEffect, useMemo, useRef } from "react";
import { MoveClassification } from "@/types/enums";
import { ClassIcon } from "./CoachRow";
import { SanText } from "./ReviewCoach";
import { RETRY_CLASSES } from "./coach";
import { useReview } from "./useReview";
import { bigGreen } from "./ReviewSummary";

const STRIP_ICONS = [
  MoveClassification.Opening,
  MoveClassification.Splendid,
  MoveClassification.Perfect,
  MoveClassification.Best,
  MoveClassification.Inaccuracy,
  MoveClassification.Mistake,
  MoveClassification.Miss,
  MoveClassification.Blunder,
];

/** Tira horizontal de jugadas con íconos, como en Chess.com. */
export function MoveStrip() {
  const { history, positions, k, actions, total } = useReview();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>(`[data-ply="${k}"]`);
    if (el && ref.current) {
      const box = ref.current;
      box.scrollTo({ left: el.offsetLeft - box.clientWidth / 2 + el.clientWidth / 2, behavior: "smooth" });
    }
  }, [k]);

  const items = useMemo(
    () =>
      history.map((m, i) => ({
        ply: i + 1,
        san: m.san,
        color: m.color as "w" | "b",
        num: Math.floor(i / 2) + 1,
        cls: positions[i + 1]?.moveClassification,
      })),
    [history, positions]
  );

  return (
    <Stack direction="row" alignItems="center" width="100%">
      <IconButton onClick={actions.prev} disabled={k <= 0} sx={{ color: "#fff" }} aria-label="Anterior">
        <Icon icon="mdi:chevron-left" width={34} />
      </IconButton>
      <Box
        ref={ref}
        sx={{
          flex: 1,
          display: "flex",
          alignItems: "center",
          gap: 0.4,
          overflowX: "auto",
          scrollbarWidth: "none",
          "&::-webkit-scrollbar": { display: "none" },
          position: "relative",
          py: 0.5,
          maskImage: "linear-gradient(90deg, transparent, #000 8%, #000 92%, transparent)",
        }}
      >
        <Box sx={{ flex: "0 0 40%" }} />
        {items.map((it) => {
          const active = it.ply === k;
          const showIcon = it.cls && STRIP_ICONS.includes(it.cls) && it.cls !== MoveClassification.Best;
          const bad = it.cls && RETRY_CLASSES.includes(it.cls);
          return (
            <Stack
              key={it.ply}
              data-ply={it.ply}
              direction="row"
              alignItems="center"
              spacing={0.5}
              onClick={() => actions.goTo(it.ply)}
              sx={{ cursor: "pointer", flexShrink: 0 }}
            >
              {it.color === "w" && (
                <Typography color="#9e9c99" fontWeight={700} fontSize="1.15rem" ml={0.8}>
                  {it.num}.
                </Typography>
              )}
              {showIcon && <ClassIcon cls={it.cls!} size={22} />}
              <Box
                sx={{
                  px: 0.8,
                  py: 0.3,
                  borderRadius: "6px",
                  fontWeight: 800,
                  fontSize: "1.2rem",
                  color: bad && it.cls ? undefined : "#fff",
                  backgroundColor: active ? "#4b4847" : "transparent",
                  borderBottom: active ? "3px solid #9e9c99" : "3px solid transparent",
                }}
                style={bad ? { color: active ? "#ff8a7a" : "#e9e7e4" } : undefined}
              >
                <SanText san={it.san} color={it.color} />
              </Box>
            </Stack>
          );
        })}
        <Box sx={{ flex: "0 0 40%" }} />
      </Box>
      <IconButton onClick={actions.next} disabled={k >= total} sx={{ color: "#fff" }} aria-label="Siguiente">
        <Icon icon="mdi:chevron-right" width={34} />
      </IconButton>
    </Stack>
  );
}

function ActionButton({
  icon,
  label,
  onClick,
  disabled,
  hideXs,
}: {
  icon: string;
  label: string;
  onClick?: () => void;
  disabled?: boolean;
  hideXs?: boolean;
}) {
  return (
    <Button
      onClick={onClick}
      disabled={disabled}
      sx={{
        flexDirection: "column",
        minWidth: 0,
        flex: 1,
        color: "#c3c2c1",
        gap: 0.3,
        py: 0.5,
        display: hideXs ? { xs: "none", sm: "inline-flex" } : undefined,
        "&.Mui-disabled": { color: "#5d5b58" },
      }}
    >
      <Icon icon={icon} width={30} />
      <Typography fontWeight={800} fontSize={{ xs: "0.85rem", sm: "0.95rem" }} lineHeight={1}>
        {label}
      </Typography>
    </Button>
  );
}

/** Barra inferior: Explicar · Mejor · Reintentar · Siguiente (y variantes). */
export function ReviewActions() {
  const { state, k, total, after, bestLine, afterLine, playedIsBest, isExploring, actions } = useReview();
  const cls = after?.moveClassification;
  const canRetry = !!cls && RETRY_CLASSES.includes(cls) && bestLine.length > 0;
  const lineLen = state.sub === "best" ? Math.min(bestLine.length, 6) : Math.min(afterLine.length, 6);

  let left: React.ReactNode;
  let main: { label: string; onClick: () => void };

  if (isExploring) {
    left = <ActionButton icon="mdi:magnify" label="Análisis" onClick={actions.toAnalysis} />;
    main = { label: "Volver", onClick: actions.backToMove };
  } else if (state.sub === "best" || state.sub === "explain") {
    left = (
      <>
        <ActionButton
          icon="mdi:chevron-left"
          label="Atrás"
          disabled={state.step <= 1}
          onClick={() => actions.setStep(Math.max(1, state.step - 1))}
        />
        <ActionButton
          icon="mdi:chevron-right"
          label="Siguiente"
          disabled={state.step >= lineLen}
          onClick={() => actions.setStep(Math.min(lineLen, state.step + 1))}
        />
        {state.sub === "best" && canRetry ? (
          <ActionButton icon="mdi:restore" label="Reintentar" onClick={actions.startRetry} hideXs />
        ) : (
          <ActionButton
            hideXs
            icon={state.sub === "best" ? "mdi:lightbulb-on-outline" : "mdi:star-circle-outline"}
            label={state.sub === "best" ? "Explicar" : "Mejor"}
            onClick={state.sub === "best" ? actions.showExplain : actions.showBest}
          />
        )}
      </>
    );
    main = { label: state.sub === "best" ? "Continuar" : "¡Entendido!", onClick: actions.backToMove };
  } else if (state.sub === "retry") {
    const done = state.retry === "correct" || state.retry === "good";
    left = (
      <>
        <ActionButton icon="mdi:eye-outline" label="Mostrar" onClick={actions.showBest} />
        <ActionButton icon="mdi:restore" label="Otra vez" onClick={actions.startRetry} disabled={!done && state.retry !== "wrong"} />
      </>
    );
    main = { label: done ? "Continuar" : "Saltar", onClick: done ? actions.next : actions.backToMove };
  } else {
    left = (
      <>
        <ActionButton icon="mdi:lightbulb-on-outline" label="Explicar" onClick={actions.showExplain} disabled={!afterLine.length || k === 0} />
        <ActionButton icon="mdi:star-circle-outline" label="Mejor" onClick={actions.showBest} disabled={!bestLine.length || k === 0 || playedIsBest} />
        {canRetry ? (
          <ActionButton icon="mdi:restore" label="Reintentar" onClick={actions.startRetry} />
        ) : (
          <ActionButton icon="mdi:chart-box-outline" label="Resumen" onClick={actions.toSummary} />
        )}
      </>
    );
    main =
      k >= total
        ? { label: "Ver resumen", onClick: actions.toSummary }
        : { label: "Siguiente", onClick: actions.next };
  }

  return (
    <Stack direction="row" alignItems="center" spacing={1} width="100%">
      <Stack direction="row" flex={{ xs: 1.15, sm: 1 }} minWidth={0}>
        {left}
      </Stack>
      <Button variant="contained" onClick={main.onClick} sx={{ ...bigGreen, flex: 1, fontSize: { xs: "1.3rem", sm: "1.5rem" } }}>
        {main.label}
      </Button>
    </Stack>
  );
}
