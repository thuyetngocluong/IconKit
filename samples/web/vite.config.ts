import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      // Three entry pages: the React gallery, a framework-free page and a sprite page.
      input: {
        main: 'index.html',
        vanilla: 'vanilla.html',
        sprite: 'sprite.html',
      },
    },
    // One style chunk is 1.3-3.5 MB of icon data (260 KB-1 MB gzip) by design:
    // the gallery loads a style on demand, so the default 500 KB size warning does not apply.
    chunkSizeWarningLimit: 4000,
  },
})
