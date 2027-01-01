import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { SimpleApp } from "./SimpleApp";
import "./simple.css";

createRoot(document.getElementById("root")!).render(<StrictMode><SimpleApp /></StrictMode>);

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  // Without it the app still works; it just needs a connection to open.
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}
