import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// VITE_BASE_PATH é definido no workflow do GitHub Pages
// (/simulador-financiamento-equipamentos/); localmente a base é "/".
export default defineConfig({
  plugins: [react()],
  base: process.env.VITE_BASE_PATH ?? "/"
});
