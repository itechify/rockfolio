import { catalogs } from './scripts/catalogs.ts'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { publish } from './scripts/site.ts'
export default defineConfig({ plugins: [react(), catalogs(), publish()], base: './' })
