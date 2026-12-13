import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Served from https://mitchelltrf.github.io/TRF-Wholesale-List/
export default defineConfig({
  base: '/TRF-Wholesale-List/',
  plugins: [react()],
})
