import { defineConfig } from 'vite'

// Relative base so the built site works at any address (GitHub Pages project URL, custom domain, etc.)
export default defineConfig({
  base: './',
  server: { port: 5174, strictPort: true },
})
