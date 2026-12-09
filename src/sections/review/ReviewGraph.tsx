import { Box } from "@mui/material";
import { useMemo } from "react";
import { Area, AreaChart, ReferenceLine, ResponsiveContainer, XAxis, YAxis } from "recharts";
import type { DotProps } from "recharts";
import { CLASSIFICATION_COLORS } from "@/constants";
import { MoveClassification } from "@/types/enums";
import { PositionEval } from "@/types/eval";

const DOT_CLASSES = [
  MoveClassification.Splendid,
  MoveClassification.Perfect,
  MoveClassification.Inaccuracy,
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
  const data: Item[] = useMemo(
    () =>
      positions.map((p, i) => {
        const line = p.lines?.[0];
        let value = 10;
        if (line?.mate) value = line.mate > 0 ? 20 : 0;
        else if (line?.cp !== undefined) value = Math.max(Math.min(line.cp / 100, 10), -10) + 10;
        return { moveNb: i, value, cls: p.moveClassification };
      }),
    [positions]
  );

  const renderDot = (props: DotProps & { payload?: Item; key?: string }) => {
    const { cx, cy, payload } = props;
    if (!payload?.cls || !DOT_CLASSES.includes(payload.cls) || cx === undefined || cy === undefined)
      return <svg key={props.key} />;
    return (
      <circle
        key={props.key}
        cx={cx}
        cy={cy}
        r={5.5}
        fill={CLASSIFICATION_COLORS[payload.cls]}
        stroke="#ffffff"
        strokeWidth={1.2}
      />
    );
  };

  return (
    <Box
      sx={{
        width: "100%",
        height,
        backgroundColor: "#403e3b",
        borderRadius: "10px",
        overflow: "hidden",
        cursor: onSelect ? "pointer" : "default",
      }}
    >
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={data}
          margin={{ top: 8, left: 0, right: 0, bottom: 0 }}
          onClick={(e) => {
            const p = e?.activePayload?.[0]?.payload as Item | undefined;
            if (p && onSelect) onSelect(p.moveNb);
          }}
        >
          <XAxis dataKey="moveNb" hide />
          <YAxis domain={[0, 20]} hide />
          <Area
            type="monotone"
            dataKey="value"
            stroke="none"
            fill="#f1f1f1"
            fillOpacity={1}
            dot={renderDot}
            activeDot={false}
            isAnimationActive={false}
          />
          <ReferenceLine y={10} stroke="#8b8987" strokeWidth={1.5} strokeOpacity={0.6} />
          {current !== undefined && (
            <ReferenceLine x={current} stroke="#81b64c" strokeWidth={3} strokeOpacity={0.9} />
          )}
        </AreaChart>
      </ResponsiveContainer>
    </Box>
  );
}
