# 9jodae-town · 다시 잇는 우리 마을 (BRIDGE TOWN)

Next.js App Router + React + TypeScript strict, npm.

## 실행
```
npm install
npm run dev        # 개발 서버
npm run typecheck  # 타입 검사
npm test           # 단위 테스트
npm run build      # 운영 빌드
```

## 소유 구분
- 서연(feature/town): app/shared, app/town, app/drive, app/bridge-town 등 공통 기반·마을·5차시
- 인애(feature/lessons): app/lessons/**
- 동녘(feature/rescue): app/rescue/**, app/api/rescue/**

공통 계약은 `app/shared/contract.ts`(타입만), 기본값은 `app/shared/defaults.ts`의 `emptyRecord()`·`initialDesign()`.
