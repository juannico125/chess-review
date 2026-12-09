import { Box } from "@mui/material";
import { useMemo } from "react";
import { Area, AreaChart, ReferenceLine, ResponsiveContainer, XAxis, YAxis } from "recharts";
import type { DotProps } from "recharts";
import { CLASSIFICATION_COLORS } from "@/constants";
import { MoveClassification } from "@/types/enums";
import { PositionEval } from "@/types/eval";
import { getLineWinPercentage } from "@/lib/engine/helpers/winPercentage";

// Como Chess.com: solo los momentos clave llevan punto
const DOT_CLASSES = [
  MoveClassification.Splendid,
  MoveClassification.Perfect,
  MoveClassification.Mistake,
  MoveClassification.Miss,
  MoveClassification.Blunder,
];

interface Item {
  moveNb: number;
  value: number;
  cls?: MoveClassification;
}

interface Props {
  positions: PositionEval[];
  current?: number;
  height?: number | string;
  onSelect?: (moveNb: number) => void;
}

/** Gráfica de evaluación estilo Chess.com (área blanca sobre fondo oscuro). */
export default function ReviewGraph({ positions, current, height = 110, onSelect }: Props) {
  // Último movimiento de teoría: también lleva punto (marrón), como en Chess.com
  const lastBook = useMemo(() => {
    let idx = -1;
    positions.forEach((p, i) => {
      if (p.moveClassification === MoveClassification.Opening) idx = i;
    });
    return idx;
  }, [positions]);

  const data: Item[] = useMemo(() => {
    return positions.map((p, i) => {
      const line = p.lines?.[0];
      let value = 50;
      if (line && (line.cp !== undefined || line.mate !== undefined)) {
        value = line.mate === 0 ? (i % 2 === 1 ? 100 : 0) : getLineWinPercentage(line);
      }
      // Margen para que los puntos no queden cortados en los bordes
      value = 3 + value * 0.94;
      const cls =
        i === lastBook ? MoveClassification.Opening : p.moveClassification;
      return { moveNb: i, value, cls };
    });
  }, [positions, lastBook]);

  const renderDot = (props: DotProps & { payload?: Item; key?: string }) => {
    const { cx, cy, payload } = props;
    const isLastBook = payload?.moveNb === lastBook && lastBook > 0;
    if (
      !payload?.cls ||
      (!DOT_CLASSES.includes(payload.cls) && !isLastBook) ||
      cx === undefined ||
      cy === undefined
    )
      return <svg key={props.key} />;
    return (
      <circle
        key={props.key}
        cx={cx}
        cy={cy}
        r={6}
        fill={isLastBook ? "#d5a47d" : CLASSIFICATION_COLORS[payload.cls]}
      />
    );
  };

  return (
    <Box
      sx={{
        width: "100%",
        height,
        backgroundColor: "#403d39",
        borderRadius: "6px",
        overflow: "hidden",
        cursor: onSelect ? "pointer" : "default",
      }}
    >
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={data}
          margin={{ top: 0, left: 0, right: 0, bottom: 0 }}
          onClick={(e) => {
            const p = e?.activePayload?.[0]?.payload as Item | undefined;
            if (p && onSelect) onSelect(p.moveNb);
          }}
        >
          <XAxis dataKey="moveNb" hide />
          <YAxis domain={[0, 100]} hide />
          <Area
            type="linear"
            dataKey="value"
            stroke="none"
            fill="#f3f3f3"
            fillOpacity={1}
            dot={renderDot}
            activeDot={false}
            isAnimationActive={false}
          />
          <ReferenceLine y={50} stroke="#8b8987" strokeWidth={1} strokeOpacity={0.6} />
          {current !== undefined && (
            <ReferenceLine x={current} stroke="#8b8987" strokeWidth={2} strokeOpacity={0.9} />
          )}
        </AreaChart>
      </ResponsiveContainer>
    </Box>
  );
}
