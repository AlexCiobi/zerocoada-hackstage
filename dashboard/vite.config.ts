import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // cssMinify: false: minificatorul păstra doar -webkit-backdrop-filter și sticla ieșea transparentă în build
  build: { cssMinify: false },
})
