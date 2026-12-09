import { Box, Stack, Typography } from "@mui/material";
import { ReactNode } from "react";
import CoachAvatar from "./CoachAvatar";

interface Props {
  icon?: ReactNode;
  title?: ReactNode;
  evalLabel?: string;
  children?: ReactNode;
  big?: boolean;
  /** Alto fijo (px) para que el tablero no salte al cambiar de jugada. */
  fixedHeight?: number;
}

/** Fila del coach: avatar + globo blanco con título, evaluación y explicación. */
export default function CoachRow({ icon, title, evalLabel, children, big, fixedHeight }: Props) {
  return (
    <Stack
      direction="row"
      alignItems="flex-end"
      spacing={1.5}
      width="100%"
      sx={fixedHeight ? { height: fixedHeight, flexShrink: 0 } : undefined}
    >
      <CoachAvatar size={big ? 76 : 62} />
      <Box
        data-coach="bubble"
        sx={{
          position: "relative",
          flex: 1,
          minWidth: 0,
          backgroundColor: "#ffffff",
          color: "#312e2b",
          borderRadius: "14px",
          px: { xs: 1.6, sm: 2.2 },
          py: { xs: 1.2, sm: 1.6 },
          boxShadow: "0 4px 14px rgba(0,0,0,.28)",
          minHeight: big ? 72 : 64,
          ...(fixedHeight
            ? { height: fixedHeight - 4, overflowY: "auto", overscrollBehavior: "contain" }
            : {}),
          "&::before": {
            content: '""',
            position: "absolute",
            left: -9,
            bottom: 18,
            borderStyle: "solid",
            borderWidth: "9px 12px 9px 0",
            borderColor: "transparent #ffffff transparent transparent",
          },
        }}
      >
        {(icon || title || evalLabel) && (
          <Stack direction="row" alignItems="center" spacing={1} mb={children ? 0.6 : 0}>
            {icon}
            <Typography
              fontWeight={800}
              fontSize={{ xs: "1.02rem", sm: "1.15rem" }}
              lineHeight={1.25}
              sx={{ flex: 1, minWidth: 0 }}
            >
              {title}
            </Typography>
            {evalLabel && (
              <Box
                sx={{
                  px: 1,
                  py: 0.35,
                  borderRadius: "6px",
                  backgroundColor: "#ececec",
                  fontWeight: 800,
                  fontSize: "0.95rem",
                  whiteSpace: "nowrap",
                }}
              >
                {evalLabel}
              </Box>
            )}
          </Stack>
        )}
        {children && (
          <Box
            sx={{
              fontSize: big ? { xs: "1.08rem", sm: "1.2rem" } : { xs: "0.98rem", sm: "1.05rem" },
              fontWeight: big ? 700 : 500,
              lineHeight: 1.35,
            }}
          >
            {children}
          </Box>
        )}
      </Box>
    </Stack>
  );
}

export function ClassIcon({ cls, size = 28 }: { cls: string; size?: number }) {
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`${base}/icons/${cls}.png`}
      alt=""
      width={size}
      height={size}
      style={{ flexShrink: 0 }}
    />
  );
}
