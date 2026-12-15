// 아이템, 제작법, 여정(퀘스트) 데이터
const ic = (body, vb = '0 0 24 24') => `<svg viewBox="${vb}" aria-hidden="true">${body}</svg>`;
export const ICON = {
  wood: ic('<rect x="3" y="8" width="18" height="8" rx="4" fill="#8a5a30"/><circle cx="19" cy="12" r="4" fill="#d9a865"/><circle cx="19" cy="12" r="1.6" fill="#8a5a30"/>'),
  stone: ic('<path d="M4 17l3-8 6-3 6 4 1 7-8 2z" fill="#9a958c"/><path d="M7 9l6-3 2 5-6 2z" fill="#c4c0b6"/>'),
  fiber: ic('<path d="M6 21c1-7 1-12-1-17M12 21c0-7 0-12 1-18M18 21c-1-7-1-11 2-16" stroke="#c8c060" stroke-width="2.2" fill="none" stroke-linecap="round"/>'),
  berry: ic('<circle cx="9" cy="14" r="4.5" fill="#d0213f"/><circle cx="15.5" cy="13" r="4" fill="#b01535"/><circle cx="12.5" cy="8.5" r="3.5" fill="#e03050"/><path d="M12 5l2-3" stroke="#4a7a20" stroke-width="2"/>'),
  herb: ic('<path d="M12 21V9M12 13c-5 0-7-4-7-7 4 0 7 2 7 7zM12 11c4 0 7-3 7-7-4 0-7 3-7 7z" fill="#8fd66a" stroke="#4a8a20" stroke-width="1.2"/>'),
  meat: ic('<path d="M5 14c0-6 6-10 11-8s5 9 0 12-11 2-11-4z" fill="#d0606a"/><path d="M8 13c1-3 4-5 7-4" stroke="#f0b0b0" stroke-width="1.6" fill="none"/><rect x="15" y="15" width="6" height="2.6" rx="1.3" transform="rotate(40 18 16)" fill="#eee0c8"/>'),
  cooked: ic('<path d="M5 14c0-6 6-10 11-8s5 9 0 12-11 2-11-4z" fill="#9a4a20"/><path d="M8 13c1-3 4-5 7-4" stroke="#d88a40" stroke-width="1.6" fill="none"/><rect x="15" y="15" width="6" height="2.6" rx="1.3" transform="rotate(40 18 16)" fill="#eee0c8"/>'),
  hide: ic('<path d="M4 7c3 1 5-2 8-1s5-1 8 1l-1 5 1 6c-3-1-5 1-8 0s-5 2-8 0l1-6z" fill="#a8743f"/><path d="M8 10h8M7 14h10" stroke="#7a4f28" stroke-width="1.2"/>'),
  fang: ic('<path d="M8 3c4 2 8 2 10 0-1 8-4 14-7 18-1-6-2-12-3-18z" fill="#f0e8d6" stroke="#bfb090"/>'),
  obsidian: ic('<path d="M12 2l7 8-3 11H8L5 10z" fill="#2a2038"/><path d="M12 2l3 8-3 11" fill="#4a3a68"/>'),
  arrow: ic('<path d="M4 20L19 5" stroke="#c8a070" stroke-width="2"/><path d="M19 5l-6 1 5 5z" fill="#888"/><path d="M4 20l1-5M4 20l5-1" stroke="#e0e0e0" stroke-width="2"/>'),
  claw: ic('<path d="M5 20c2-8 6-14 14-16-3 4-6 9-7 16zM9 21c1-4 3-7 6-9" fill="#e8dcc0" stroke="#a89878"/>'),
  poultice: ic('<rect x="5" y="7" width="14" height="12" rx="3" fill="#8fd66a"/><path d="M12 9v8M8 13h8" stroke="#fff" stroke-width="2.4"/>'),
  heart: ic('<path d="M12 21s-8-5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 6-8 11-8 11z" fill="#e0473a"/>'),
  bolt: ic('<path d="M13 2L5 14h6l-1 8 8-12h-6z" fill="#e6c648"/>'),
  food: ic('<path d="M5 14c0-6 6-10 11-8s5 9 0 12-11 2-11-4z" fill="#d98b3a"/>'),
  warm: ic('<path d="M12 3c3 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-4 3-7 1 2 2 3 3 3 0-3-1-5 0-7z" fill="#57c0e6"/>'),
  fist: ic('<path d="M7 11V7a2 2 0 0 1 4 0v3-4a2 2 0 0 1 4 0v4a2 2 0 0 1 4 0v5c0 4-3 7-7 7s-7-3-7-7v-2a2 2 0 0 1 2-2z" fill="#d8a070"/>'),
  club: ic('<path d="M6 21l8-10" stroke="#7a5030" stroke-width="3" stroke-linecap="round"/><ellipse cx="16" cy="7" rx="4" ry="6" transform="rotate(40 16 7)" fill="#9a6838"/>'),
  spear: ic('<path d="M4 20L18 6" stroke="#8a6038" stroke-width="2.2"/><path d="M18 6l3-4-1 5-4 2z" fill="#aaa"/>'),
  axe: ic('<path d="M7 21l7-12" stroke="#7a5030" stroke-width="2.6" stroke-linecap="round"/><path d="M11 6c3-4 8-4 10 0l-3 6c-2-2-5-3-7-2z" fill="#888"/>'),
  dagger: ic('<path d="M5 19l3-3" stroke="#a87040" stroke-width="3.5" stroke-linecap="round"/><path d="M8 16L20 4l-2 8-7 7z" fill="#2a2038" stroke="#6a5a88"/>'),
  bow: ic('<path d="M6 3c9 3 12 9 15 18" stroke="#8a5a30" stroke-width="2.4" fill="none"/><path d="M6 3l15 18" stroke="#e0d8c0" stroke-width="1"/><path d="M5 19L18 8" stroke="#c8a070" stroke-width="1.6"/>'),
  sling: ic('<path d="M4 4c0 8 4 12 8 14M20 4c0 8-4 12-8 14" stroke="#8a4a30" stroke-width="2" fill="none"/><circle cx="12" cy="18" r="3.4" fill="#777"/>'),
  shield: ic('<circle cx="12" cy="12" r="9" fill="#9a6838" stroke="#5a3a1a" stroke-width="2"/><circle cx="12" cy="12" r="2.6" fill="#999"/>'),
  torch: ic('<path d="M11 22l1-12" stroke="#7a5030" stroke-width="3" stroke-linecap="round"/><path d="M12 2c3 3 4 5 3 7s-5 2-6 0 0-4 3-7z" fill="#ffa030"/>'),
  armor: ic('<path d="M7 3l5 2 5-2 4 5-3 3v10H6V11L3 8z" fill="#a8743f" stroke="#6a4520"/>'),
  wall: ic('<rect x="3" y="4" width="18" height="16" fill="#9a6838"/><path d="M3 9h18M3 15h18M9 4v5M15 9v6M9 15v5" stroke="#5a3a1a" stroke-width="1.3"/>'),
  floor: ic('<path d="M2 14l10-5 10 5-10 5z" fill="#9a6838" stroke="#5a3a1a"/>'),
  ramp: ic('<path d="M3 20h18V6z" fill="#9a6838" stroke="#5a3a1a"/>'),
  door: ic('<rect x="3" y="3" width="18" height="18" fill="#9a6838"/><rect x="8" y="8" width="8" height="13" fill="#4a2a10"/>'),
  fire: ic('<path d="M12 3c3 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-4 3-7 1 2 2 3 3 3 0-3-1-5 0-7z" fill="#ff8a3d"/><path d="M4 21h16" stroke="#6a4020" stroke-width="2.4"/>'),
  bench: ic('<rect x="3" y="9" width="18" height="3" fill="#9a6838"/><path d="M5 12v8M19 12v8" stroke="#6a4020" stroke-width="2.4"/><circle cx="9" cy="7.5" r="2" fill="#999"/>'),
  bed: ic('<rect x="2" y="12" width="20" height="5" rx="1" fill="#d8bc6a"/><rect x="12" y="10" width="10" height="4" rx="1" fill="#8a5a38"/><path d="M2 17v3M22 17v3" stroke="#5a3a1a" stroke-width="2"/>'),
  torchpost: ic('<path d="M12 22V9" stroke="#6a4020" stroke-width="3"/><path d="M12 2c2.5 2.5 3.5 4 2.5 6s-4 2-5 0 0-3.5 2.5-6z" fill="#ffa030"/>'),
  trap: ic('<path d="M4 20l2-10 2 10M10 20l2-13 2 13M16 20l2-10 2 10" fill="#a07a4a"/>'),
  beacon: ic('<path d="M6 22l2-10h8l2 10z" fill="#777"/><path d="M12 2c3 3 5 5 4 8s-7 3-8 0 1-5 4-8z" fill="#ff8a3d"/>'),
};

export const ITEMS = {
  wood: '나무', stone: '돌', fiber: '섬유', berry: '열매', herb: '약초', meat: '생고기', cooked: '구운 고기',
  hide: '가죽', fang: '송곳니', obsidian: '흑요석', arrow: '화살', claw: '곰 발톱', poultice: '약초 찜질',
};
export const INV_ORDER = ['wood', 'stone', 'fiber', 'berry', 'meat', 'cooked', 'hide', 'fang', 'herb', 'obsidian', 'arrow', 'claw'];

// give: 'w:무기' 주무기, 'o:보조' 보조손, 'armor' 방어구, 객체 = 아이템 수량
export const RECIPES = [
  { id: 'club', name: '몽둥이', icon: 'club', cost: { wood: 4 }, give: 'w:club', desc: '첫 무기. 나무를 베고 돌을 깨는 데도 쓴다.' },
  { id: 'torch', name: '횃불', icon: 'torch', cost: { wood: 1, fiber: 1 }, give: 'o:torch', desc: '보조손(G). 밤길을 밝히고 늑대를 물리친다. 체온 손실 감소.' },
  { id: 'sling', name: '투석끈', icon: 'sling', cost: { fiber: 3, hide: 1 }, give: 'w:sling', desc: '돌을 던지는 원거리 무기. 꾹 눌렀다 떼서 던진다.' },
  { id: 'arrow', name: '화살 5개', icon: 'arrow', cost: { wood: 1, stone: 1, fiber: 1 }, give: { arrow: 5 }, desc: '사냥 활의 탄환.' },
  { id: 'poultice', name: '약초 찜질', icon: 'poultice', cost: { herb: 2, berry: 1 }, give: { poultice: 1 }, desc: 'H로 사용. 4초에 걸쳐 체력 45 회복.' },
  { id: 'cook', name: '고기 굽기', icon: 'cooked', cost: { meat: 1 }, give: { cooked: 1 }, fire: true, multi: true, desc: '모닥불 곁에서. 구운 고기는 배를 든든히 채운다.' },
  { id: 'spear', name: '돌창', icon: 'spear', cost: { wood: 3, stone: 2, fiber: 2 }, give: 'w:spear', bench: true, desc: '긴 사거리 찌르기. 불빛 안에서 늑대를 찌르기 좋다.' },
  { id: 'axe', name: '돌도끼', icon: 'axe', cost: { wood: 3, stone: 3, fiber: 2 }, give: 'w:axe', bench: true, desc: '높은 피해. 나무 3배 채집, 흑요석을 캘 수 있다.' },
  { id: 'bow', name: '사냥 활', icon: 'bow', cost: { wood: 4, fiber: 4, hide: 1 }, give: 'w:bow', bench: true, desc: '꾹 눌러 당겼다 쏜다. 겨누기는 우클릭.' },
  { id: 'shield', name: '나무 방패', icon: 'shield', cost: { wood: 6, hide: 2 }, give: 'o:shield', bench: true, desc: '보조손(G). 우클릭으로 막으면 정면 피해 80% 감소.' },
  { id: 'armor', name: '가죽 옷', icon: 'armor', cost: { hide: 5, fiber: 3 }, give: 'armor', bench: true, desc: '받는 피해 25% 감소, 밤 추위 40% 감소.' },
  { id: 'dagger', name: '흑요석 단검', icon: 'dagger', cost: { obsidian: 2, wood: 1, fiber: 1 }, give: 'w:dagger', bench: true, desc: '매우 빠른 공격. 등 뒤를 찌르면 2.2배.' },
];

// 여정: 순서대로 진행되며 조건은 누적 기록으로 확인한다
export const QUESTS = [
  { title: '첫 도구', story: '맨손으로는 오래 버틸 수 없다.', steps: [
    { t: '나무 6개 베기 (E)', n: 6, v: g => g.stats.got.wood },
    { t: '돌 3개 줍기 (E)', n: 3, v: g => g.stats.got.stone },
    { t: '몽둥이 만들기 (Tab 제작)', n: 1, v: g => g.owned.club ? 1 : 0 },
  ], reward: { berry: 3 } },
  { title: '작업대', story: '제대로 된 도구는 제대로 된 자리에서 나온다.', steps: [
    { t: '섬유 4개 모으기 (풀숲)', n: 4, v: g => g.stats.got.fiber },
    { t: '작업대 설치 (B 건축 → 6)', n: 1, v: g => g.stats.placed.bench ? 1 : 0 },
  ], reward: { arrow: 5 } },
  { title: '첫 번째 집', story: '밤은 길고 늑대는 배고프다. 벽과 지붕이 필요하다.', steps: [
    { t: '벽이나 문 4개 세우기', n: 4, v: g => g.stats.built.wall + g.stats.built.door },
    { t: '지붕 올리기 (벽 위에 바닥)', n: 1, v: g => g.stats.roof ? 1 : 0 },
    { t: '지붕 아래에 침대 놓기', n: 1, v: g => g.stats.shelteredBed ? 1 : 0 },
  ], reward: { cooked: 2 } },
  { title: '사냥꾼의 길', story: '가죽은 옷이 되고, 옷은 겨울을 막는다.', steps: [
    { t: '돌창이나 사냥 활 만들기', n: 1, v: g => (g.owned.spear || g.owned.bow) ? 1 : 0 },
    { t: '가죽 5장 얻기', n: 5, v: g => g.stats.got.hide },
    { t: '가죽 옷 만들기', n: 1, v: g => g.armor ? 1 : 0 },
  ], reward: { arrow: 8, poultice: 1 } },
  { title: '검은 돌', story: '동쪽 바위 언덕 너머에 날카로운 검은 돌이 잠들어 있다.', target: 'obsidian', steps: [
    { t: '돌도끼 만들기', n: 1, v: g => g.owned.axe ? 1 : 0 },
    { t: '흑요석 3개 캐기 (동쪽 언덕)', n: 3, v: g => g.stats.got.obsidian },
    { t: '흑요석 단검 만들기', n: 1, v: g => g.owned.dagger ? 1 : 0 },
  ], reward: { cooked: 2, poultice: 1 } },
  { title: '숲의 왕', story: '북쪽 숲 깊은 굴에 섬의 왕이 산다. 그 발톱은 봉화의 열쇠다.', target: 'den', steps: [
    { t: '북쪽 숲의 곰 굴 찾기', n: 1, v: g => g.stats.foundDen ? 1 : 0 },
    { t: '거대 곰 쓰러뜨리기', n: 1, v: g => g.stats.kills.bear >= 1 ? 1 : 0 },
  ], reward: { arrow: 10 } },
  { title: '봉화대', story: '언덕 정상에 불을 올리면 바다 건너 부족이 볼 것이다.', target: 'summit', steps: [
    { t: '동쪽 언덕 정상 오르기', n: 1, v: g => g.stats.foundSummit ? 1 : 0 },
    { t: '봉화대 세우기 (나무20·돌15·가죽4·곰 발톱)', n: 1, v: g => g.beacon ? 1 : 0 },
  ], reward: { poultice: 2, cooked: 2 } },
  { title: '마지막 밤', story: '불을 올리면 섬의 모든 포식자가 몰려온다. 우두머리 검치호도.', target: 'summit', steps: [
    { t: '밤에 봉화 밝히기 (E)', n: 1, v: g => g.finale ? 1 : 0 },
    { t: '새벽까지 봉화 지키기 또는 우두머리 처치', n: 1, v: g => g.won ? 1 : 0 },
  ] },
];
export const BEACON_COST = { wood: 20, stone: 15, hide: 4, claw: 1 };
