import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// GitHub Pages project site: https://<user>.github.io/<repo>/
// Default repo name is "journal". If the GitHub repo has another name,
// rebuild with: VITE_BASE=/yeni-repo-adi/ npm run build
const pagesBase = process.env.VITE_BASE ?? '/journal/'

export default defineConfig(() => ({
  // Keep local `npm run dev` at `/`. Production build and `npm run preview`
  // use the GitHub Pages project path.
  base: process.env.npm_lifecycle_event === 'dev' ? '/' : pagesBase,
  plugins: [react()],
  optimizeDeps: {
    exclude: ['@huggingface/transformers'],
  },
  worker: {
    format: 'es' as const,
  },
}))
