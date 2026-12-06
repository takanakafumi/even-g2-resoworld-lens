import { defineConfig } from 'vite'

// Per Even Hub docs ("Your First App"): packaged assets must resolve
// relative to index.html, so base is './'.
export default defineConfig({
  base: './',
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
  },
})
