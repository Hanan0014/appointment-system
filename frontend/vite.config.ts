import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // The API only accepts this port in development, so fail if it is taken.
  server: { port: 5173, strictPort: true },
})
