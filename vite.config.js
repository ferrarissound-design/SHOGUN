import { defineConfig } from "vite";
export default defineConfig({
  base: "./",
  worker: { format: "es" },
  server: {
    fs: {
      deny: [
        "**/private/**",
        "**/.git/**",
        "**/*.kif",
        "**/*.kifu",
        "**/*.csa",
        "**/.env*",
      ],
    },
    headers: {
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Embedder-Policy": "require-corp",
    },
  },
});
