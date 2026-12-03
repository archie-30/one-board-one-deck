// 產生資料用的「測試」（很慢，平常的 npm run test 不跑）：npx vitest run -c scripts/vitest.gen.config.ts
import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } },
  test: { include: ['scripts/**/*.test.ts'], environment: 'node', root: fileURLToPath(new URL('..', import.meta.url)) },
})
