import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// `--mode demo` builds the public page: the same app, answered inside the browser tab
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  base: mode === 'demo' ? './' : '/',
  define: { __DEMO__: JSON.stringify(mode === 'demo') },
}))
