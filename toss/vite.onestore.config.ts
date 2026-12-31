// 원스토어판 — 토스판과 같은 입력(index.html, public/)에 연결부만 바꿔 물려 ../dist/onestore/ 를 만든다.
// 사용: npm run build:onestore
import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  plugins: [{
    name: 'nova-ace:onestore-entry',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        const parts = html.split('/src/main.ts')
        if (parts.length !== 2) throw new Error('index.html 에서 연결부 자리를 찾지 못했다 — scripts/prepare.mjs 확인')
        return parts.join('/src/onestore.ts')
      },
    },
  }],
  build: { target: 'es2022', assetsInlineLimit: 0, outDir: '../dist/onestore', emptyOutDir: true, modulePreload: false },
})
