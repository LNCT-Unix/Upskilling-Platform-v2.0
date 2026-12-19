import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    allowedHosts: true,
    host: '0.0.0.0',
    proxy: {
      '/api': {
<<<<<<< Updated upstream
        target: 'http://localhost:8080', // yahan apna deployed backend URL
=======
        target: 'https://faced-carbon-instrument-relatives.trycloudflare.com', // yahan apna deployed backend URL
>>>>>>> Stashed changes
        changeOrigin: true,
        secure: true,
        cookieDomainRewrite: 'localhost',
      },
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/test/setup.js',
  },
})