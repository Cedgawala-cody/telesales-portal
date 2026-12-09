import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' makes the build work on GitHub Pages, Netlify or any sub-folder
export default defineConfig({ plugins: [react()], base: './' });
