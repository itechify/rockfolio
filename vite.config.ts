import { catalogs } from './scripts/catalogs.ts'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { publish } from './scripts/site.ts'

export default defineConfig({
  plugins: [react(), catalogs(), publish()],
  base: './',
  build: {
    rolldownOptions: {
      output: {
        // The shared pieces of the list otherwise become dozens of tiny requests.
        // Keep the startup error screen independent, along with each dynamic import.
        codeSplitting: {
          groups: [
            { name: 'startup', test: /\/src\/start\.ts$/, priority: 4 },
            { name: 'catalog', test: /\/src\/catalog\.ts$/, priority: 3 },
            { name: 'react', test: /\/node_modules\/react(-dom)?\//, priority: 2 },
            { name: 'atlas', test: /\/src\/main\.tsx$/, priority: 1 },
          ],
        },
      },
    },
  },
})
