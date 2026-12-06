import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'
import { readFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'

/** index.html 裡的 %APP_VERSION% 換成 src/data/version.ts 的版本號（「請把裝置轉成橫向」下面那一行） */
const appVersion = () => readFileSync(new URL('./src/data/version.ts', import.meta.url), 'utf8').match(/number:\s*'([^']+)'/)?.[1] ?? ''
const versionInHtml = { name: 'obod-version', transformIndexHtml: (html: string) => html.replaceAll('%APP_VERSION%', appVersion()) }

/** 樣式裡的 :active 也套到 .pressing（手機點一下太快放開，core/press.ts 會讓按下的樣子至少留一下） */
const pressAlias = {
  name: 'obod-press',
  enforce: 'pre' as const,
  transform(code: string, id: string) {
    if (!/\.css($|\?)|[?&]type=style/.test(id) || !code.includes(':active')) return null
    return { code: code.replace(/:active(?![\w-])/g, ':is(:active,.pressing)'), map: null }
  },
}

// base: GitHub Pages 用 /one-board-one-deck/（由部署流程設定 VITE_BASE），
// Capacitor 打包與本機則用相對路徑 ./
export default defineConfig({
  base: process.env.VITE_BASE ?? './',
  plugins: [vue(), tailwindcss(), versionInHtml, pressAlias],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    include: ['src/engine/**/*.test.ts', 'src/core/**/*.test.ts', 'server/src/**/*.test.ts'],
    environment: 'node',
  },
})
