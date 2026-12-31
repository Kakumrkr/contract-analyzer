import { defineConfig } from "@playwright/test";

// `npm run e2e` drives the full app. `npm run e2e:demo` drives the public page,
// which has no server behind it.
const demo = !!process.env.DEMO;
const port = demo ? 5183 : 5182;
const web = `http://127.0.0.1:${port}`;

const api = {
  command: "python -m uvicorn app.main:app --port 8012",
  cwd: "../backend",
  env: {
    DATABASE_URL: "",
    OPENAI_API_KEY: "",
    DATA_DIR: "data/browser-tests",
    FRONTEND_ORIGIN: web,
    SECURE_COOKIE: "0",
  },
  url: "http://127.0.0.1:8012/health",
};

export default defineConfig({
  testDir: "e2e",
  outputDir: demo ? "test-results/demo" : "test-results/app",
  workers: demo ? undefined : 1,
  fullyParallel: demo,
  timeout: 40000,
  use: {
    baseURL: web,
    channel: process.platform === "win32" ? "msedge" : undefined,
    viewport: { width: 1440, height: 920 },
  },
  webServer: demo
    ? [
        {
          command: `vite build --mode demo && vite preview --mode demo --host 127.0.0.1 --port ${port} --strictPort`,
          url: web,
        },
      ]
    : [
        api,
        {
          command: `npm run dev -- --host 127.0.0.1 --port ${port} --strictPort`,
          env: { VITE_BACKEND_URL: "http://127.0.0.1:8012" },
          url: web,
        },
      ],
});
