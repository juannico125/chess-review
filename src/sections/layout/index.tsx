import { CssBaseline, ThemeProvider, createTheme } from "@mui/material";
import { PropsWithChildren, useEffect, useMemo, useState } from "react";
import NavBar from "./NavBar";
import CloudSync from "@/sections/cloud/CloudSync";
import { red } from "@mui/material/colors";
import { useLocalStorage } from "@/hooks/useLocalStorage";
import { MAIN_THEME_COLOR } from "@/constants";
import { useAtomValue } from "jotai";
import { useRouter } from "next/router";
import { reviewAtom } from "@/sections/review/states";
import { gameEvalAtom } from "@/sections/analysis/states";

export default function Layout({ children }: PropsWithChildren) {
  const [isDarkMode, setDarkMode] = useLocalStorage("useDarkMode", true);
  const router = useRouter();
  const review = useAtomValue(reviewAtom);
  const gameEval = useAtomValue(gameEvalAtom);
  const [isSmall, setIsSmall] = useState(false);
  useEffect(() => {
    const check = () => setIsSmall(window.innerWidth < 1200);
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);
  // Pantalla de revisión en celular: sin barra superior y sin scroll
  const focusMode = isSmall && router.pathname === "/" && !!gameEval && review.mode === "review";
  useEffect(() => {
    const html = document.documentElement;
    if (!focusMode) return;
    const prev = { o: html.style.overflow, b: document.body.style.overscrollBehavior };
    html.style.overflow = "hidden";
    document.body.style.overscrollBehavior = "none";
    window.scrollTo(0, 0);
    return () => {
      html.style.overflow = prev.o;
      document.body.style.overscrollBehavior = prev.b;
    };
  }, [focusMode]);

  const theme = useMemo(
    () =>
      createTheme({
        palette: {
          mode: isDarkMode ? "dark" : "light",
          error: {
            main: red[400],
          },
          primary: {
            main: MAIN_THEME_COLOR,
          },
          secondary: {
            main: isDarkMode ? "#3c3a37" : "#ffffff",
          },
          ...(isDarkMode
            ? {
                background: { default: "#302e2b", paper: "#262522" },
                text: { primary: "#ffffff", secondary: "#bababa" },
              }
            : {}),
        },
        typography: {
          fontFamily:
            '"Nunito", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
          button: { fontWeight: 800, textTransform: "none" },
        },
        shape: { borderRadius: 8 },
        components: {
          MuiButton: {
            styleOverrides: {
              containedPrimary: {
                color: "#ffffff",
                boxShadow: "0 4px 0 0 #45753c",
                "&:hover": { backgroundColor: "#a3d160" },
              },
            },
          },
          MuiPaper: { styleOverrides: { root: { backgroundImage: "none" } } },
        },
      }),
    [isDarkMode]
  );

  if (isDarkMode === null) return null;

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      {!focusMode && (
        <NavBar
          darkMode={isDarkMode}
          switchDarkMode={() => setDarkMode((val) => !val)}
        />
      )}
      <CloudSync />
      <main
        style={
          focusMode
            ? { margin: 0, height: "100dvh", overflow: "hidden", touchAction: "manipulation" }
            : { margin: "2vh 1vw" }
        }
      >
        {children}
      </main>
    </ThemeProvider>
  );
}
