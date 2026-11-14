import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react-swc';
import path from 'node:path';

// One React renderer for the website's jsdom harness and staff UI under test.
export default defineConfig({
  plugins: [react()],
  test: { environment: 'jsdom', setupFiles: ['./src/test/setup.ts'], include: ['staff-app/src/components/*.test.tsx'] },
  resolve: { alias: { react: path.resolve(__dirname, 'node_modules/react') } },
});
