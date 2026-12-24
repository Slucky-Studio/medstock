import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/space-grotesk/400.css";
import "@fontsource/space-grotesk/500.css";
import "@fontsource/space-grotesk/700.css";
import { App } from "./ui/App.tsx";
import { initPwa } from "./ui/pwa.ts";
import { initKeyboard } from "./ui/keyboard.ts";
import { initPress } from "./ui/press.ts";
import { initSettings } from "./storage/settingsRepo.ts";
import "./ui/styles.css";

initPwa();
initPress();
initKeyboard();

const root = document.getElementById("root");
// Tema e sfondo prima del primo disegno, per evitare il lampo di colore.
void initSettings().catch(() => undefined).finally(() => {
  if (root) createRoot(root).render(<StrictMode><App /></StrictMode>);
});
