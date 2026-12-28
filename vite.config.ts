import { defineConfig } from "@lovable.dev/vite-tanstack-config";

export default defineConfig({
  tanstackStart: {
    ssr: { enabled: false },
    server: { entry: "server" },
  },
});