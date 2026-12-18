import { defineConfig } from 'vitest/config'

// 수업 모듈·AI 구조대 테스트는 node:test로 작성되어 `node --test`로 따로 실행한다(package.json test 스크립트).
export default defineConfig({
  test: {
    include: ['app/**/*.test.ts', 'app/**/*.test.tsx'],
    exclude: ['node_modules/**', 'app/rescue/tests/**', 'app/lessons/__tests__/**'],
    environment: 'node',
  },
})
