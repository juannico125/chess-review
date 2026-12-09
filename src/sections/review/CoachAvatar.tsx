import { Box } from "@mui/material";

/** Avatar original del coach: un caballo con birrete sobre un círculo verde. */
export default function CoachAvatar({ size = 64 }: { size?: number }) {
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  return (
    <Box
      sx={{
        width: size,
        height: size,
        flexShrink: 0,
        position: "relative",
        borderRadius: "50%",
        background: "radial-gradient(circle at 35% 30%, #9fd16a, #5d9139)",
        boxShadow: "0 3px 0 #3f6b2a, 0 6px 14px rgba(0,0,0,.35)",
        overflow: "visible",
      }}
      aria-hidden
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`${base}/piece/cburnett/wN.svg`}
        alt=""
        style={{
          position: "absolute",
          width: "78%",
          left: "12%",
          bottom: "6%",
          filter: "drop-shadow(0 2px 2px rgba(0,0,0,.35))",
        }}
      />
      {/* Birrete */}
      <svg
        viewBox="0 0 40 24"
        style={{
          position: "absolute",
          width: "58%",
          left: "24%",
          top: "-14%",
          transform: "rotate(-12deg)",
        }}
      >
        <polygon points="20,0 40,8 20,16 0,8" fill="#262522" />
        <path d="M9 12 v6 c0 3 22 3 22 0 v-6 l-11 4.5z" fill="#3c3a37" />
        <line x1="34" y1="9" x2="34" y2="19" stroke="#f7c631" strokeWidth="1.6" />
        <circle cx="34" cy="20" r="1.8" fill="#f7c631" />
      </svg>
    </Box>
  );
}
