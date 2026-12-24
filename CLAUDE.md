# Hamster Runtime

DevVault: Projects/Hamster Runtime

튜브가 든 블록을 쌓으면 햄스터가 즉시 달려가는 웹 퍼즐. **기준 문서는 `docs/V2.md`** (규칙·조작·화면).
공용 계약은 `src/core/contract.ts` · `src/game/contract.ts` · `src/art/names.ts`. 바꾸면 양쪽을 같이 고친다.

## 스택
TypeScript + Canvas 2D + DOM + Vite. 프레임워크 없음. 테스트 Vitest. 그림은 Blender(bpy) 로 렌더링한 webp.

## 명령
- `npm run dev` 개발 서버 / `npm run build` 빌드 / `npm test` 단위 테스트 / `npm run typecheck`
- `npm run single` 파일 하나짜리 HTML
- `node tests/e2e/play.cjs`, `node tests/e2e/levels.cjs [id ...]` 실제 입력 시험 (playwright 필요)
- `npx vite-node tools/levels/check.ts [--need] [id ...]` 레벨 검사 표
- `node tools/art/check.mjs` 그림 이름·용량 검사

## 구조
- `src/core/` 순수 로직. DOM·Canvas import 금지. `live.ts`(판 전체를 매번 다시 계산), `session.ts`(놓기·집기·무르기), `verify.ts`, `daily2.ts`·`rogue2.ts`·`maker.ts`·`share2.ts`(세 모드), 그 아래 `links`·`gears`·`parts`·`srs`·`stack`
- `src/game/` 판 화면. `openGame()` 하나로 연다. 개발용: `/src/game/dev/game-dev.html?level=<파일 이름>`
- `src/shell/` 메뉴·저장(`save.ts`, 키 `hamster-runtime:v2`)·세 모드 화면
- `src/data/levels2/*.json` 모험 36판, `chapters.ts` 장, `shop.ts` 옷장, `minos.ts` 블록, `prices.ts`·`relics2.ts` 로그라이크. 재혁이 직접 고칠 수 있다
- `src/art/`, `public/art/` 그림. 만드는 스크립트는 `tools/art/`
- `tests/` 단위 테스트. 기대값은 손으로 계산한 값을 쓴다 (구현과 같은 로직으로 계산 금지). 규칙 테스트는 `tests/fixtures/minos.ts` 를 쓴다

## 코드 규칙
- 규칙 문서에 없는 메커니즘을 임의로 추가하지 않는다. 애매하면 멈추고 묻는다
- 미노는 회전만, 거울 없음. 조작은 키보드만으로도, 마우스·터치만으로도 전부 (V2 3절)
- 스위치 = ㄱ자 관 (A = 공통의 반시계 쪽 직각, B = 시계 쪽, 기어 시계 = A→B). 일자·C 상태 없음
- 레벨마다 참조 풀이를 저장하고 테스트로 검증 (클리어, 씨앗 3, 왕관). 빈 판에서 먹히는 씨앗은 0
- 기능 단위로 커밋
