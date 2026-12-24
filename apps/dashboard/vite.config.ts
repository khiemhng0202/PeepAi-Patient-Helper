import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port: 5173 },
  build: {
    rollupOptions: {
      // Two pages: the dashboard at / and the judge page at /demo.
      input: {
        main: new URL("./index.html", import.meta.url).pathname,
        demo: new URL("./demo/index.html", import.meta.url).pathname,
      },
    },
  },
});
