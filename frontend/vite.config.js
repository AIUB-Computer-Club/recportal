import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: true,
    port: 5173,
    // The PHP API is served separately; see "Local development" in docs/DEPLOYMENT.md.
    proxy: {
      '/api': 'http://localhost:8000'
    }
  }
})
