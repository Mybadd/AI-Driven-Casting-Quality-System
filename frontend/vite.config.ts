import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', 'CASTINGIQ_')
  const target = env.CASTINGIQ_API_TARGET || 'http://127.0.0.1:8000'
  const proxy = { '/api': target, '/health': target }
  return { plugins: [react()], server: { proxy }, preview: { proxy } }
})
