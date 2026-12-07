import { defineConfig } from 'vite'
export default defineConfig({
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: { panel: 'panel.html' },
      // motion ships "use client" directives for RSC; they are meaningless in an extension bundle.
      onwarn(warning, warn) { if (warning.code !== 'MODULE_LEVEL_DIRECTIVE') warn(warning) },
    },
  },
})
