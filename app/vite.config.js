import { defineConfig } from 'vite';

// base 用相對路徑：可直接放在 GitHub Pages 子路徑，也可用 `npm run preview` 在本機離線執行。
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  test: { include: ['tests/**/*.test.js'] },
});
