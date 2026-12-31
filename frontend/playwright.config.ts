import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "e2e",
  workers: 1,
  timeout: 40000,
  use: {
    baseURL: "http://127.0.0.1:5182",
    channel: process.platform === "win32" ? "msedge" : undefined,
    viewport: { width: 1440, height: 920 },
  },
  webServer: [
    {
      command: "python -m uvicorn app.main:app --port 8012",
      cwd: "../backend",
      env: {
        DATABASE_URL: "",
        OPENAI_API_KEY: "",
        DATA_DIR: "data/browser-tests",
        FRONTEND_ORIGIN: "http://127.0.0.1:5182",
        SECURE_COOKIE: "0",
      },
      url: "http://127.0.0.1:8012/health",
    },
    {
      command: "npm run dev -- --host 127.0.0.1 --port 5182 --strictPort",
      env: { VITE_BACKEND_URL: "http://127.0.0.1:8012" },
      url: "http://127.0.0.1:5182",
    },
  ],
});
