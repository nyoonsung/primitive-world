# 원시의 경계 (Primitive World)

브라우저에서 바로 하는 3D 원시 생존·제작 게임. 섬에서 살아남아 석기 → 청동기 → 철기로 발전하고, 집을 짓고, 보스를 쓰러뜨린 뒤 카누를 타고 섬을 떠나는 것이 목표입니다.

**플레이:** https://nyoonsung.github.io/primitive-world/

## 조작
| 키 | 동작 |
|---|---|
| WASD / Shift | 이동 / 달리기 |
| 마우스 좌·우 | 공격 / 막기·조준 |
| E | 채집·사용 |
| Tab | 제작·가방 |
| B | 건축 모드 (좌클릭 설치, X 철거 모드, R 재료) |
| C / Space | 구르기 / 점프 |
| M | 지도 |
| Q / H | 먹기 / 치료 |

모바일(가로 화면) 터치 조작도 지원합니다.

## 구조
- `index.html`, `game.js` — 빌드된 게임 (GitHub Pages에서 그대로 실행)
- `models/` — 캐릭터·동물·무기 모델 (base64 GLB)
- `tex/` — 지형·나무·돌 PBR 텍스처와 하늘 HDRI (Poly Haven, CC0)
- `source/src/` — 소스 코드 (Three.js)

## 빌드
```bash
cd source
npm install
npm run build   # 저장소 루트의 game.js를 다시 만든다
```
