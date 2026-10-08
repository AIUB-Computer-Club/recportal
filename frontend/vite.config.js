import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: true,
    port: 5173,
    // The PHP API runs separately (e.g. `php -S localhost:8000 -t ../backend` style setup
    // or a deployed server). See docs/DEPLOYMENT.md.
    proxy: {
      '/api': 'http://localhost:8000'
    }
  }
})
