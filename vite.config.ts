import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  plugins: [react()],
  // Two pages: the simulator with the lab, and the simple installable app.
  build: { target: "es2022", rolldownOptions: { input: ["index.html", "prompt/index.html"] } },
});
