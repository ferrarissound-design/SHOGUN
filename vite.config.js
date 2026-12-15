import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
export default defineConfig({
  base: "./",
  // Pages serves the root redirect. Vite serves and bundles the game itself.
  plugins: [
    {
      name: "shogun-game-html",
      transformIndexHtml: {
        order: "pre",
        handler(html, ctx) {
          if (ctx.path === "/index.html")
            return readFileSync(
              new URL("./game.html", import.meta.url),
              "utf8",
            );
          return html;
        },
      },
    },
  ],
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
