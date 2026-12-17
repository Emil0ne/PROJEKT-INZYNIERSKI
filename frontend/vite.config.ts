import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    include: ['src/**/*.test.{ts,tsx}'],
    css: false,
    // Testy nie mogą zależeć od lokalnego .env.local – zawsze startują w trybie demo (bez backendu).
    env: { VITE_API_URL: '', VITE_MAPTILER_KEY: '' },
  },
})
