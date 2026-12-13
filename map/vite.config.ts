import { defineConfig } from 'vite'
// permite citirea din ../shared în dev
// cssMinify: false: minificatorul păstra doar -webkit-backdrop-filter și sticla ieșea transparentă în build
export default defineConfig({ server: { fs: { allow: ['..'] } }, build: { cssMinify: false } })
