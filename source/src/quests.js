// 4막 32장 여정. v(g) 는 누적 기록으로 진행도를 계산한다.
const got = (k) => g => g.stats.got[k] || 0;
const made = (k) => g => g.stats.crafted[k] || 0;
const placed = (k) => g => g.stats.placed[k] || 0;
const kill = (k) => g => g.stats.kills[k] || 0;
const has = (k) => g => (g.tools[k] || g.offs[k] || g.armors[k]) ? 1 : 0;
const visit = (k) => g => g.stats.visited[k] ? 1 : 0;
const S = (t, n, v) => ({ t, n, v });

export const ACTS = ['1막 · 돌의 시대', '2막 · 청동의 불꽃', '3막 · 철과 얼음', '4막 · 귀환'];
export const QUESTS = [
  // ---------------- 1막
  { act: 0, title: '첫 도구', story: '맨손으로는 오래 버틸 수 없다.', steps: [S('나무 6개 베기 (E)', 6, got('wood')), S('돌 3개 줍기 (E)', 3, got('stone')), S('몽둥이 만들기 (Tab)', 1, has('club'))], reward: { berry: 4 } },
  { act: 0, title: '불과 밧줄', story: '섬유를 꼬면 밧줄이 되고, 밧줄은 모든 도구를 묶는다.', steps: [S('섬유 6개 모으기 (풀숲)', 6, got('fiber')), S('밧줄 2개 만들기', 2, made('rope')), S('모닥불에 장작 넣기', 1, g => g.stats.fuel || 0)], reward: { cooked: 1 } },
  { act: 0, title: '작업대', story: '제대로 된 도구는 제대로 된 자리에서 나온다.', steps: [S('작업대 설치 (B → 6)', 1, placed('bench'))], reward: { rope: 2 } },
  { act: 0, title: '첫 번째 집', story: '밤은 길고 늑대는 배고프다. 벽과 지붕이 필요하다.', steps: [S('벽이나 문 4개 세우기', 4, g => g.stats.built.wall + g.stats.built.door), S('지붕 올리기 (벽 위에 바닥)', 1, g => g.stats.roof ? 1 : 0), S('지붕 아래에 침대 놓기', 1, g => g.stats.shelteredBed ? 1 : 0)], reward: { cooked: 2 } },
  { act: 0, title: '사냥꾼', story: '고기는 배를, 가죽은 몸을 지킨다.', steps: [S('사슴이나 멧돼지 2마리 사냥', 2, g => (g.stats.kills.deer || 0) + (g.stats.kills.boar || 0)), S('가죽 4장 얻기', 4, got('hide')), S('고기 3번 굽기 (모닥불)', 3, made('cook'))], reward: { herb: 2 } },
  { act: 0, title: '석기 장인', story: '돌을 깨려면 곡괭이가, 나무를 넘기려면 도끼가 필요하다.', steps: [S('돌 곡괭이 만들기', 1, has('stone_pick')), S('돌도끼 만들기', 1, has('stone_axe')), S('가죽 옷 만들기', 1, has('hide_armor'))], reward: { rope: 2, berry: 3 } },
  { act: 0, title: '깃털과 활', story: '새 둥지에서 깃털을 모아 활을 만들자.', steps: [S('깃털 4개 (새 둥지)', 4, got('feather')), S('사냥 활 만들기', 1, has('bow')), S('화살 만들기', 1, g => made('arrow')(g) + made('arrow2')(g))], reward: { arrow: 6 } },
  { act: 0, title: '첫 수확', story: '풀숲에서 얻은 씨앗을 심으면 사냥이 없는 날도 굶지 않는다.', steps: [S('밭 만들고 설치하기', 1, placed('farm')), S('밀 씨앗 심기 (밭에서 E)', 1, g => g.stats.planted || 0), S('밀 3단 수확', 3, got('wheat'))], reward: { seed: 2 } },
  { act: 0, title: '숲의 왕', story: '북쪽 숲 깊은 굴에 섬의 왕이 산다.', target: 'den', steps: [S('북쪽 숲의 곰 굴 찾기', 1, g => g.stats.foundDen ? 1 : 0), S('곰왕 쓰러뜨리기', 1, kill('bearKing'))], reward: { cooked: 3, poultice: 2 } },
  // ---------------- 2막
  { act: 1, title: '불의 기술', story: '늪의 점토로 화로를 쌓으면 돌이 녹는다.', target: 'swamp', steps: [S('점토 6개 (늪·해변)', 6, got('clay')), S('화로 만들고 설치하기', 1, placed('furnace'))], reward: { coal: 3 } },
  { act: 1, title: '광부', story: '동쪽 언덕과 광산 협곡의 바위에 빛나는 광맥이 있다.', target: 'mine', steps: [S('구리 광석 6개', 6, got('copper_ore')), S('주석 광석 3개', 3, got('tin_ore')), S('석탄 6개', 6, got('coal'))], reward: { charcoal: 2 } },
  { act: 1, title: '첫 주괴', story: '구리와 주석을 섞어 녹이면 청동이 된다.', steps: [S('구리 주괴 2개', 2, got('copper_ingot')), S('주석 주괴 1개', 1, got('tin_ingot')), S('청동 주괴 2개', 2, got('bronze_ingot'))], reward: { copper_ore: 2 } },
  { act: 1, title: '모루', story: '청동을 두드릴 단단한 받침이 필요하다.', steps: [S('모루 만들고 설치하기 (화로)', 1, placed('anvil'))], reward: { rope: 3 } },
  { act: 1, title: '청동 도구', story: '더 단단한 곡괭이로 더 깊은 광맥을.', steps: [S('청동 곡괭이', 1, has('bronze_pick')), S('청동 도끼', 1, has('bronze_axe'))], reward: { plank: 6 } },
  { act: 1, title: '무두장이', story: '날가죽은 썩고, 무두질한 가죽은 남는다.', steps: [S('무두질대 설치', 1, placed('tanner')), S('무두질 가죽 6장', 6, got('leather')), S('무두질 갑옷', 1, has('leather_armor'))], reward: { bone: 2 } },
  { act: 1, title: '늪의 군주', story: '늪 한가운데에서 거대한 악어가 사람을 기다린다.', target: 'lair', steps: [S('늪 한가운데 돌섬 찾기', 1, g => g.stats.foundLair ? 1 : 0), S('악어왕 쓰러뜨리기', 1, kill('crocKing'))], reward: { stew: 2, salve: 1 } },
  { act: 1, title: '청동 전사', story: '청동 날과 청동 비늘옷.', steps: [S('청동 검이나 청동 창', 1, g => has('bronze_sword')(g) || has('bronze_spear')(g)), S('청동 갑옷', 1, has('bronze_armor'))], reward: { bronze_arrow: 8 } },
  { act: 1, title: '부엌', story: '스튜 한 그릇이면 하루를 버틴다.', steps: [S('조리솥 설치', 1, placed('pot')), S('스튜 2번 끓이기', 2, made('stew'))], reward: { mushroom: 3 } },
  // ---------------- 3막
  { act: 2, title: '북쪽의 추위', story: '설산은 밤이 아니어도 얼어붙는다. 털가죽 외투 없이는 오를 수 없다.', target: 'snow', steps: [S('털가죽 외투 만들기 (무두질대)', 1, has('fur_cloak')), S('북쪽 설산에 들어서기', 1, visit('snow'))], reward: { soup: 2 } },
  { act: 2, title: '붉은 돌', story: '설산과 화산의 녹슨 바위에는 철이 잠들어 있다. 청동 곡괭이가 필요하다.', target: 'snow', steps: [S('철광석 8개', 8, got('iron_ore'))], reward: { coal: 4 } },
  { act: 2, title: '철의 시대', story: '철은 청동보다 단단하고, 더 뜨거운 불을 원한다.', steps: [S('철 주괴 4개', 4, got('iron_ingot')), S('철 곡괭이', 1, has('iron_pick'))], reward: { iron_ore: 3 } },
  { act: 2, title: '하늘의 여왕', story: '설산 정상의 둥지. 그 깃털 하나면 바다를 건널 돛을 짤 수 있다.', target: 'peak', steps: [S('설산 정상 오르기', 1, g => g.stats.foundPeak ? 1 : 0), S('독수리 여왕 쓰러뜨리기', 1, kill('eagleQueen'))], reward: { potion: 1 } },
  { act: 2, title: '철 전사', story: '철 검과 철 갑옷.', steps: [S('철 검', 1, has('iron_sword')), S('철 갑옷', 1, has('iron_armor'))], reward: { iron_arrow: 8 } },
  { act: 2, title: '불의 산', story: '동쪽 화산의 검은 유리. 검치호들의 땅이다.', target: 'volcano', steps: [S('화산에 들어서기', 1, visit('volcano')), S('흑요석 4개 (청동 곡괭이)', 4, got('obsidian')), S('흑요석 단검', 1, has('obsidian_dagger'))], reward: { salve: 2 } },
  { act: 2, title: '귀환의 길', story: '섬은 넓다. 토템끼리는 혼이 오간다.', steps: [S('귀환 토템 2개 설치', 2, placed('totem'))], reward: { fang: 2 } },
  { act: 2, title: '요새', story: '마지막 밤을 버틸 벽은 벽돌이어야 한다.', steps: [S('벽돌 20개 굽기', 20, got('brick')), S('벽돌 벽 8개 세우기 (R로 재료 변경)', 8, g => g.stats.builtMat.brick || 0)], reward: { bread: 3 } },
  // ---------------- 4막
  { act: 3, title: '명궁', story: '여왕의 깃털로 장궁을.', steps: [S('장궁 만들기', 1, has('longbow')), S('철 화살 만들기', 1, made('iron_arrow'))], reward: { iron_arrow: 8 } },
  { act: 3, title: '돛', story: '가죽을 꿰매 바람을 받을 돛을 만든다.', steps: [S('돛 만들기 (무두질대)', 1, got('sail'))], reward: { rope: 4 } },
  { act: 3, title: '큰 카누', story: '남쪽 해변 선착장에서 바다를 건널 배를 짓는다.', target: 'dock', steps: [S('선착장에서 큰 카누 짓기 (E)', 1, g => g.canoe ? 1 : 0)], reward: { stew: 2 } },
  { act: 3, title: '봉화대', story: '언덕 정상에 불을 올리면 바다 건너 부족이 볼 것이다.', target: 'summit', steps: [S('언덕 정상 오르기', 1, g => g.stats.foundSummit ? 1 : 0), S('봉화대 세우기', 1, g => g.beacon ? 1 : 0)], reward: { potion: 2, stew: 2 } },
  { act: 3, title: '마지막 밤', story: '불을 올리면 섬의 모든 포식자가 몰려온다. 화산의 우두머리 검치호도.', target: 'summit', steps: [S('밤에 봉화 밝히기 (E)', 1, g => g.finale || g.won ? 1 : 0), S('새벽까지 지키기 또는 우두머리 처치', 1, g => g.won ? 1 : 0)] },
  { act: 3, title: '귀환', story: '북소리가 들린다. 카누에 올라라. 그러나 깊은 바다 밑에서 무언가가 깨어난다…', target: 'dock', steps: [S('카누를 타고 바다로 (E) — 심해의 군주를 쓰러뜨려라', 1, g => g.sailed ? 1 : 0)] },
];
export const BEACON_COST = { wood: 20, stone: 15, hide: 4, claw: 1, iron_ingot: 2 };
export const CANOE_COST = { plank: 40, rope: 16, leather: 8, sail: 1, scale: 1, iron_ingot: 4 };
