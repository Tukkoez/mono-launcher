import React from "react";
import ReactDOM from "react-dom/client";
import { MotionConfig } from "motion/react";
import App from "./App";
import { ToastProvider } from "./components/Toasts";
import { parseThemeStyle, readStoredAccent } from "./lib/ctx";
import {
  CUSTOM_THEME_ACTIVE_KEY,
  CUSTOM_THEME_KEY,
  applyThemeState,
  parseCustomThemes,
} from "./lib/theme";
import "./styles.css";
import "./extras.css";
import "./theme.css";
import "./oneclient.css";

const customs = parseCustomThemes(localStorage.getItem(CUSTOM_THEME_KEY));
const activeCustomId = localStorage.getItem(CUSTOM_THEME_ACTIVE_KEY);
const activeCustom = customs.find((theme) => theme.id === activeCustomId) ?? null;
applyThemeState(document.documentElement, {
  theme: activeCustom?.base ?? (localStorage.getItem("theme") === "light" ? "light" : "dark"),
  themeStyle: activeCustom?.style ?? parseThemeStyle(localStorage.getItem("themeStyle")),
  accents: localStorage.getItem("accents") !== "off",
  accent: readStoredAccent(),
  custom: activeCustom,
});

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <MotionConfig reducedMotion="user">
      <ToastProvider>
        <App />
      </ToastProvider>
    </MotionConfig>
  </React.StrictMode>
);
