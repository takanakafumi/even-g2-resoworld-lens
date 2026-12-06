import { defineConfig } from 'vite'

// Build stamps in JST, embedded into the bundle so the glasses can show
// exactly which build is loaded (see src/version.ts).
const now = new Date()
const full = now.toLocaleString('sv-SE', { timeZone: 'Asia/Tokyo' }).slice(0, 16) // YYYY-MM-DD HH:mm
const stamp = `${Number(full.slice(5, 7))}/${Number(full.slice(8, 10))} ${full.slice(11, 16)}`

// Per Even Hub docs ("Your First App"): packaged assets must resolve
// relative to index.html, so base is './'.
export default defineConfig({
  base: './',
  define: {
    __BUILD_TIME__: JSON.stringify(`${full} JST`),
    __BUILD_STAMP__: JSON.stringify(stamp),
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
  },
})
