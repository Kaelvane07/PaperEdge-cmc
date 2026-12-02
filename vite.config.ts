import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { journalApi } from "./server/plugin.mjs";

const here = new URL(".", import.meta.url).pathname;

export default defineConfig(({ mode }) => ({
  plugins: mode === "sample" ? [react()] : [react(), journalApi()],
  define: { "import.meta.env.VITE_SAMPLE": JSON.stringify(mode === "sample" ? "1" : "") },
  server: {
    port: 5180,

    fs: {
      deny: [
        ".env",
        ".env.*",
        "*.{crt,pem,key,p12,pfx,cer,der}",
        ".npmrc",
        "**/.git/**",
        `${decodeURIComponent(here)}data/**`,
        `${decodeURIComponent(here)}backups/**`,
        "*.db",
        "*.db-*",
      ],
    },
    watch: { ignored: ["**/data/**"] },
  },
}));
