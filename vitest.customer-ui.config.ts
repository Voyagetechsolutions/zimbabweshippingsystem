import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react-swc';
import path from 'node:path';
export default defineConfig({
  plugins:[react()],
  test:{environment:'jsdom',setupFiles:['./src/test/setup.ts'],include:['customer-app/src/screens/*.test.tsx']},
  resolve:{alias:{react:path.resolve(__dirname,'node_modules/react')}},
});
