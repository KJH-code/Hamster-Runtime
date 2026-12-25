# Hamster Runtime

튜브가 든 나무 블록을 떨어뜨려 쌓으면, 햄스터가 **그 즉시** 이어진 데까지 달려가는 웹 퍼즐.
모두 집에 보내면 클리어, 가는 길에 해바라기씨 3개를 먹으면 완벽, 기준 개수 이하로 놓으면 왕관.

사이트: https://kjh-code.github.io/Hamster-Runtime/ (PC·휴대폰, 키보드만으로도 마우스·터치만으로도)

- **모험** 6장 × 6판: 나무방 · 고양이 낮잠 · 놀이터 · 톱니 시계방 · 비밀 굴 · 큰 기계
- **오늘의 퍼즐**: 한국 시간 날짜로 매일 쉬움·어려움 두 판
- **끝없는 굴**: 블록·부품·유물을 모으며 내려가는 로그라이크
- **레벨 만들기**: 직접 깨면 공유 링크(`#m=코드`)가 나온다
- **옷장·도감**: 모은 씨앗으로 모자·블록 무늬·방

규칙·조작·화면 기준은 [`docs/V2.md`](docs/V2.md).

## 실행
```bash
npm install
npm run dev        # 개발 서버
npm test           # 단위 테스트
npm run build      # 타입 검사 + 빌드
npm run single     # 파일 하나짜리 HTML (dist-single/HamsterRuntime.html)
```
`main` 에 push 하면 GitHub Actions 가 테스트 → 빌드 → Pages 배포.

실제 입력으로 하는 시험 (playwright 가 있는 환경):
```bash
node tests/e2e/play.cjs     # 키보드만 / 마우스만 / 터치만으로 한 판 깨기, 작은 화면, 끝없는 굴 (이름을 주면 하나만)
node tests/e2e/levels.cjs   # 모험 레벨 전부를 마우스로 깨기 (참조 풀이)
```

## 폴더
| 폴더 | 내용 |
|---|---|
| `src/core` | 순수 로직. `live.ts` 가 판이 바뀔 때마다 처음부터 계산한다 |
| `src/game` | 판 화면: 그리기, 입력, 연출, 소리 |
| `src/shell` | 타이틀, 지도, 옷장, 도감, 설정, 저장, 세 모드 |
| `src/data/levels2` | 모험 레벨 |
| `src/art`, `public/art` | 그림 이름·로더, 3D 로 렌더링한 그림 |
| `tools/art` | 그림을 만드는 Blender 스크립트 |
| `tools/levels` | 레벨 풀이 탐색·검사 |
