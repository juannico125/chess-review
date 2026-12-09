import { CssBaseline, ThemeProvider, createTheme } from "@mui/material";
import { PropsWithChildren, useMemo } from "react";
import NavBar from "./NavBar";
import CloudSync from "@/sections/cloud/CloudSync";
import { red } from "@mui/material/colors";
import { useLocalStorage } from "@/hooks/useLocalStorage";
import { MAIN_THEME_COLOR } from "@/constants";

export default function Layout({ children }: PropsWithChildren) {
  const [isDarkMode, setDarkMode] = useLocalStorage("useDarkMode", true);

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
      <NavBar
        darkMode={isDarkMode}
        switchDarkMode={() => setDarkMode((val) => !val)}
      />
      <CloudSync />
      <main style={{ margin: "2vh 1vw" }}>{children}</main>
    </ThemeProvider>
  );
}
