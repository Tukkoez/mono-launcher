import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { ToastProvider } from "./components/Toasts";
import "./styles.css";
import "./extras.css";

const storedTheme = localStorage.getItem("theme");
if (storedTheme === "dark" || storedTheme === "light") {
  document.documentElement.dataset.theme = storedTheme;
}
document.documentElement.dataset.accents = localStorage.getItem("accents") === "off" ? "off" : "on";
const storedAccent = localStorage.getItem("accent");
document.documentElement.dataset.accent =
  storedAccent === "aqua" || storedAccent === "violet" || storedAccent === "amber" ? storedAccent : "green";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ToastProvider>
      <App />
    </ToastProvider>
  </React.StrictMode>
);
