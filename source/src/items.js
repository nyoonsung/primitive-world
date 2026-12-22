// 아이템·제작·장비 데이터 (석기 → 청동기 → 철기)
import { ICON as BASE_ICON } from './data.js';

const sv = (b) => `<svg viewBox="0 0 24 24" aria-hidden="true">${b}</svg>`;
const ore = (c, s = '#6a645c') => sv(`<path d="M3 17l3-9 7-4 7 5 1 8-9 4z" fill="${s}"/><circle cx="9" cy="12" r="2.2" fill="${c}"/><circle cx="14.5" cy="9" r="1.7" fill="${c}"/><circle cx="15" cy="15" r="2" fill="${c}"/>`);
const ingot = (c, d) => sv(`<path d="M3 15l4-5h12l2 5-4 4H5z" fill="${c}"/><path d="M7 10h12l2 5H5z" fill="${d}"/>`);
const pick = (c) => sv(`<path d="M12 9l-6 13" stroke="#7a5030" stroke-width="2.6" stroke-linecap="round"/><path d="M3 8c5-5 13-5 18 0l-2 1c-4-3-10-3-14 0z" fill="${c}"/>`);
const axe = (c) => sv(`<path d="M7 21l7-12" stroke="#7a5030" stroke-width="2.6" stroke-linecap="round"/><path d="M11 6c3-4 8-4 10 0l-3 6c-2-2-5-3-7-2z" fill="${c}"/>`);
const sword = (c) => sv(`<path d="M5 19l2-2M4 16l4 4" stroke="#7a5030" stroke-width="2.4" stroke-linecap="round"/><path d="M7 17L19 5l1-1-1 3L9 19z" fill="${c}" stroke="#333" stroke-width=".6"/>`);
const spear = (c) => sv(`<path d="M4 20L18 6" stroke="#8a6038" stroke-width="2.2"/><path d="M18 6l3-4-1 5-4 2z" fill="${c}"/>`);
const armor = (c) => sv(`<path d="M7 3l5 2 5-2 4 5-3 3v10H6V11L3 8z" fill="${c}" stroke="#3a2a1a"/><path d="M9 11h6M9 15h6" stroke="rgba(0,0,0,.3)"/>`);
const bowl = (c) => sv(`<path d="M3 11h18a9 7 0 0 1-18 0z" fill="#8a5a30"/><ellipse cx="12" cy="11" rx="9" ry="2.4" fill="${c}"/>`);
const shield = (c) => sv(`<path d="M12 2l8 3v6c0 6-4 9-8 11-4-2-8-5-8-11V5z" fill="${c}" stroke="#3a2a1a"/><circle cx="12" cy="11" r="2.4" fill="#bbb"/>`);
const arrow = (c) => sv(`<path d="M4 20L19 5" stroke="#c8a070" stroke-width="2"/><path d="M19 5l-6 1 5 5z" fill="${c}"/><path d="M4 20l1-5M4 20l5-1" stroke="#e0e0e0" stroke-width="2"/>`);
export const BRONZE = 0xc8853e, IRON = 0x9aa3ad, MOON = 0xa8bcff;

export const ICON = Object.assign({}, BASE_ICON, {
  spirit_dust: sv('<circle cx="8" cy="9" r="2.2" fill="#9fffd0"/><circle cx="15" cy="7" r="1.6" fill="#a0c8ff"/><circle cx="13" cy="15" r="2.6" fill="#c8ffe8"/><circle cx="7" cy="17" r="1.3" fill="#9fffd0"/>'),
  star_iron: sv('<path d="M5 15l4-9 8 1 3 8-7 5z" fill="#4a3a6a"/><path d="M9 6l4 6 4-5M5 15l8-3 7 3" stroke="#b090ff" stroke-width="1.2" fill="none"/>'),
  relic: sv('<rect x="6" y="3" width="12" height="18" rx="1" fill="#8c877c"/><path d="M9 7l3 3 3-3M9 12h6M9 16l3-2 3 2" stroke="#6ff0ff" stroke-width="1.4" fill="none"/>'),
  pet_treat: sv('<circle cx="12" cy="13" r="7" fill="#e8b860"/><circle cx="9.5" cy="11" r="1.3" fill="#9fffd0"/><circle cx="14" cy="14" r="1.3" fill="#a0c8ff"/><circle cx="11" cy="16" r="1" fill="#9fffd0"/>'),
  star_charm: sv('<path d="M12 2v4" stroke="#c8a070" stroke-width="1.5"/><path d="M12 6l2 5 5 .5-4 3.5 1.5 5-4.5-3-4.5 3 1.5-5-4-3.5 5-.5z" fill="#c8b0ff" stroke="#6a50a0"/>'),
  pet_wolf: sv('<circle cx="12" cy="12" r="10" fill="#9fd8ff" opacity=".22"/><path d="M5 17l2-9 3 3h4l3-3 2 9-7 3z" fill="#d8ecff"/><circle cx="10" cy="14" r="1" fill="#2a4a6a"/><circle cx="14" cy="14" r="1" fill="#2a4a6a"/>'),
  pet_deer: sv('<circle cx="12" cy="12" r="10" fill="#a8ffb8" opacity=".22"/><path d="M8 4l1 4M6 6l3 2M16 4l-1 4M18 6l-3 2" stroke="#c8a070" stroke-width="1.5"/><path d="M8 10h8l-1 8-3 2-3-2z" fill="#c8f0b0"/><circle cx="10.5" cy="13" r=".9" fill="#2a4a2a"/><circle cx="13.5" cy="13" r=".9" fill="#2a4a2a"/>'),
  pet_boar: sv('<circle cx="12" cy="12" r="10" fill="#ffb26a" opacity=".22"/><ellipse cx="12" cy="13" rx="7" ry="6" fill="#e8c8a0"/><ellipse cx="12" cy="15" rx="3" ry="2" fill="#c89878"/><path d="M8 16l-1 2M16 16l1 2" stroke="#fff" stroke-width="1.4"/><circle cx="9.5" cy="11" r=".9" fill="#3a2a1a"/><circle cx="14.5" cy="11" r=".9" fill="#3a2a1a"/>'),
  clay: sv('<path d="M4 15c0-5 4-8 8-8s8 3 8 8-4 5-8 5-8 0-8-5z" fill="#b8704a"/><path d="M8 12c2-2 6-2 8 0" stroke="#e09a70" stroke-width="1.4" fill="none"/>'),
  coal: ore('#1a1a1a', '#3a3632'), copper_ore: ore('#d8793a'), tin_ore: ore('#d8dde0'), iron_ore: ore('#b05a40', '#5a5550'),
  charcoal: sv('<rect x="4" y="8" width="16" height="9" rx="3" fill="#222"/><path d="M7 10l4 5M12 10l4 5" stroke="#555"/>'),
  copper_ingot: ingot('#c86a30', '#e8935a'), tin_ingot: ingot('#a8b0b6', '#dfe4e8'), bronze_ingot: ingot('#a8702e', '#d89a50'), iron_ingot: ingot('#6a7078', '#aab2ba'),
  plank: sv('<rect x="3" y="6" width="18" height="5" fill="#b88050"/><rect x="3" y="13" width="18" height="5" fill="#a07040"/><path d="M3 8.5h18M3 15.5h18" stroke="rgba(60,30,10,.4)"/>'),
  rope: sv('<path d="M5 18c0-6 14-6 14-12" stroke="#c8a860" stroke-width="3" fill="none"/><path d="M5 18c2-1 3-2 3-4" stroke="#8a7040" stroke-width="1.5" fill="none"/>'),
  brick: sv('<rect x="3" y="8" width="18" height="9" rx="1" fill="#b0503a"/><path d="M3 12.5h18M10 8v4.5M15 12.5V17" stroke="#7a3020"/>'),
  leather: sv('<path d="M5 5h14l-1 14H6z" fill="#8a5028"/><path d="M8 8h8M8 12h8" stroke="#c88a50" stroke-dasharray="2 1.5"/>'),
  bone: sv('<path d="M7 17L17 7" stroke="#eee4cc" stroke-width="3.4" stroke-linecap="round"/><circle cx="6" cy="16" r="2.2" fill="#eee4cc"/><circle cx="8" cy="18.5" r="2.2" fill="#eee4cc"/><circle cx="16" cy="5.5" r="2.2" fill="#eee4cc"/><circle cx="18.5" cy="8" r="2.2" fill="#eee4cc"/>'),
  feather: sv('<path d="M5 20C8 11 13 5 20 3c-2 8-7 13-15 17z" fill="#e0d8c8"/><path d="M5 20L16 8" stroke="#8a7a60"/>'),
  mushroom: sv('<path d="M4 12a8 7 0 0 1 16 0z" fill="#c8402a"/><circle cx="9" cy="9" r="1.2" fill="#fff"/><circle cx="14" cy="8" r="1" fill="#fff"/><rect x="10" y="12" width="4" height="7" rx="1.5" fill="#efe4cc"/>'),
  seed: sv('<ellipse cx="8" cy="12" rx="2" ry="3" fill="#c8a050"/><ellipse cx="14" cy="9" rx="2" ry="3" fill="#b89040"/><ellipse cx="15" cy="16" rx="2" ry="3" fill="#d0aa58"/>'),
  wheat: sv('<path d="M12 22V6" stroke="#c8a050" stroke-width="1.6"/><path d="M12 6l-3-3M12 6l3-3M12 10l-4-2M12 10l4-2M12 14l-4-2M12 14l4-2" stroke="#e0b860" stroke-width="2.2" stroke-linecap="round"/>'),
  flour: sv('<path d="M6 8h12l-1 12H7z" fill="#e8dcc0"/><path d="M8 8c0-3 8-3 8 0" fill="#d8c8a0"/>'),
  bread: sv('<path d="M3 14c0-5 4-7 9-7s9 2 9 7v3H3z" fill="#c88a40"/><path d="M8 9l1 3M12 8v4M16 9l-1 3" stroke="#9a6020"/>'),
  jerky: sv('<path d="M4 8l14-3 2 5-14 9z" fill="#7a3a20"/><path d="M7 10l9-3M8 14l8-4" stroke="#a05a30"/>'),
  stew: bowl('#a05a2a'), soup: bowl('#c8a040'), potion: sv('<path d="M9 3h6v4l4 6a6 6 0 0 1-14 0l4-6z" fill="#e04a6a"/><rect x="9" y="2" width="6" height="2" fill="#8a6040"/>'),
  salve: sv('<ellipse cx="12" cy="15" rx="8" ry="5" fill="#6a8a40"/><ellipse cx="12" cy="13" rx="8" ry="3" fill="#a8d070"/>'),
  fur_cloak: armor('#d8d0c0'), hide_armor: armor('#a8743f'), leather_armor: armor('#7a4a24'), bronze_armor: armor('#c8853e'), iron_armor: armor('#8a929a'),
  stone_pick: pick('#999'), bronze_pick: pick('#c8853e'), iron_pick: pick('#b8c0c8'),
  stone_axe: axe('#888'), bronze_axe: axe('#c8853e'), iron_axe: axe('#b8c0c8'),
  bone_club: BASE_ICON.club, obsidian_spear: spear('#3a2a58'), bronze_sword: sword('#d0904a'), iron_sword: sword('#c8d0d8'),
  stone_spear: spear('#aaa'), bronze_spear: spear('#d0904a'), iron_spear: spear('#c8d0d8'),
  wood_shield: shield('#9a6838'), bronze_shield: shield('#c8853e'), iron_shield: shield('#8a929a'),
  bronze_arrow: arrow('#c8853e'), iron_arrow: arrow('#c8d0d8'),
  longbow: BASE_ICON.bow, hammer: sv('<path d="M8 21l5-11" stroke="#7a5030" stroke-width="2.6" stroke-linecap="round"/><rect x="8" y="3" width="11" height="7" rx="1" fill="#8a929a" transform="rotate(25 13 6)"/>'),
  furnace: sv('<path d="M4 21V9l8-6 8 6v12z" fill="#7a6a5a"/><path d="M8 21v-6a4 4 0 0 1 8 0v6z" fill="#ff7a30"/>'),
  anvil: sv('<path d="M3 8h14l4 3h-6v3l3 4H6l3-4v-3H5z" fill="#4a4f55"/>'),
  pot: sv('<path d="M4 9h16v6a6 6 0 0 1-6 6h-4a6 6 0 0 1-6-6z" fill="#3a3a3a"/><path d="M7 9c0-3 10-3 10 0" stroke="#666" fill="none"/><path d="M9 6c0-2 1-2 1-4M14 6c0-2 1-2 1-4" stroke="#bbb"/>'),
  tanner: sv('<path d="M4 21L8 3M20 21L16 3" stroke="#6a4020" stroke-width="2"/><rect x="7" y="6" width="10" height="10" fill="#a8743f"/>'),
  chest: sv('<rect x="3" y="8" width="18" height="12" rx="1" fill="#8a5a30"/><path d="M3 12h18" stroke="#4a2a10" stroke-width="1.5"/><rect x="10" y="10" width="4" height="4" fill="#d8b060"/>'),
  farm: sv('<path d="M2 18l4-6h12l4 6z" fill="#6a4a2a"/><path d="M8 12v-5M12 12V5M16 12V7" stroke="#8fd66a" stroke-width="2"/>'),
  totem: sv('<rect x="8" y="3" width="8" height="18" fill="#8a5a30"/><circle cx="10.5" cy="8" r="1.2" fill="#fff"/><circle cx="13.5" cy="8" r="1.2" fill="#fff"/><path d="M9 13h6M9 17h6" stroke="#d8643a" stroke-width="2"/>'),
  canoe: sv('<path d="M2 12h20c-2 5-6 7-10 7S4 17 2 12z" fill="#8a5a30"/><path d="M12 12V4l6 7" fill="#e8dcc0"/>'),
  lantern: sv('<rect x="8" y="7" width="8" height="12" rx="2" fill="#5a5048"/><rect x="9.5" y="9" width="5" height="8" fill="#ffc060"/><path d="M10 7c0-3 4-3 4 0" stroke="#5a5048" fill="none" stroke-width="1.5"/>'),
  brick_wall: sv('<rect x="3" y="4" width="18" height="16" fill="#b0503a"/><path d="M3 9h18M3 15h18M9 4v5M15 9v6M9 15v5" stroke="#6a2a1a" stroke-width="1.3"/>'),
  sail: sv('<path d="M6 3v18M6 4c8 2 12 8 12 14H6z" fill="#e8dcc0" stroke="#8a7050"/>'),
  scale: sv('<path d="M12 3c5 3 8 7 8 11a8 8 0 0 1-16 0c0-4 3-8 8-11z" fill="#4a7a4a"/><path d="M8 12c2 1 6 1 8 0M8 16c2 1 6 1 8 0" stroke="#2a4a2a"/>'),
  eagle_plume: sv('<path d="M5 20C8 11 13 5 20 3c-2 8-7 13-15 17z" fill="#d8a040"/><path d="M5 20L16 8" stroke="#6a4010"/>'),
  glowcap: sv('<path d="M4 13a8 8 0 0 1 16 0c-2 2-14 2-16 0z" fill="#ffc850"/><path d="M6 14h12" stroke="#fff3c0" stroke-width="2"/><rect x="10" y="14" width="4" height="7" rx="1.6" fill="#efe4f4"/>'),
  glow_silk: sv('<path d="M5 18c0-7 5-5 7-9s7-3 7 2-6 4-8 8" stroke="#6affc0" stroke-width="2" fill="none"/><path d="M4 12c5-4 11 5 16 0" stroke="#40e0e8" stroke-width="1.6" fill="none"/>'),
  lumen: sv('<path d="M12 2l4 7-1.500 12h-5L8 9z" fill="#ffe887"/><path d="M12 2v19M8 9h8" stroke="#fff" stroke-width="1"/><path d="M5 11l2 8M19 11l-2 8" stroke="#ffd040" stroke-width="2"/>'),
  moon_ore: ore('#e8f2ff', '#3a3f5a'), moon_ingot: ingot('#8fa4d8', '#e2ecff'),
  abyss_heart: sv('<path d="M12 21C5 15 3 11 5 7c2-3 6-2 7 1 1-3 5-4 7-1 2 4 0 8-7 14z" fill="#30d8ff"/><path d="M12 8l-2 4 3 2-2 4" stroke="#fff" stroke-width="1.4" fill="none"/>'),
  heart_charm: sv('<path d="M8 3c2 3 6 3 8 0" stroke="#c8a070" stroke-width="1.5" fill="none"/><path d="M12 21c-5-4-7-7-5.500-10C8 9 11 9.500 12 12c1-2.500 4-3 5.500-1 1.500 3-.5 6-5.500 10z" fill="#60e8ff" stroke="#e2ecff"/>'),
  glow_stew: bowl('#40d8c0'), glow_tonic: sv('<path d="M9 3h6v4l4 6a6 6 0 0 1-14 0l4-6z" fill="#40e8d0"/><rect x="9" y="2" width="6" height="2" fill="#8a6040"/>'),
  moon_pick: pick('#c8d8ff'), moon_sword: sword('#c8d8ff'), moon_spear: spear('#c8d8ff'), moon_bow: BASE_ICON.bow, moon_shield: shield('#9fb4e8'), moon_armor: armor('#9fb4e8'), moon_arrow: arrow('#c8d8ff'),
  lumen_lantern: sv('<rect x="8" y="7" width="8" height="12" rx="2" fill="#5a6088"/><path d="M12 9l2.500 4-2.500 5-2.500-5z" fill="#ffe887"/><path d="M10 7c0-3 4-3 4 0" stroke="#5a6088" fill="none" stroke-width="1.5"/>'),
  saber_fang: sv('<path d="M7 3c4 3 9 3 12 0-1 9-5 15-9 19-1-7-2-13-3-19z" fill="#fff4d8" stroke="#c0a070"/>'),
});

// 아이템 이름
export const ITEMS = {
  wood: '나무', stone: '돌', fiber: '섬유', berry: '열매', herb: '약초', meat: '생고기', cooked: '구운 고기', hide: '가죽', fang: '송곳니',
  obsidian: '흑요석', arrow: '돌화살', claw: '곰 발톱', poultice: '약초 찜질',
  clay: '점토', coal: '석탄', copper_ore: '구리 광석', tin_ore: '주석 광석', iron_ore: '철광석', charcoal: '숯',
  copper_ingot: '구리 주괴', tin_ingot: '주석 주괴', bronze_ingot: '청동 주괴', iron_ingot: '철 주괴',
  star_iron: '별철', spirit_dust: '정령 가루', relic: '고대 유물', pet_treat: '정령 과자', star_charm: '별빛 부적',
  plank: '판자', rope: '밧줄', brick: '벽돌', leather: '무두질 가죽', bone: '뼈', feather: '깃털',
  mushroom: '버섯', seed: '밀 씨앗', wheat: '밀', flour: '밀가루', bread: '빵', jerky: '육포', stew: '고기 스튜', soup: '버섯 수프',
  potion: '치유 물약', salve: '상처 연고', bronze_arrow: '청동 화살', iron_arrow: '철 화살',
  scale: '악어왕 비늘', eagle_plume: '여왕의 깃털', saber_fang: '검치 송곳니',
  glowcap: '빛버섯', glow_silk: '빛실', lumen: '빛수정', moon_ore: '달은 광석', moon_ingot: '달은 주괴', abyss_heart: '심연의 심장', heart_charm: '심장 부적', glow_stew: '빛버섯 스튜', glow_tonic: '빛의 영약', moon_arrow: '달은 화살',
};
export const INV_GROUPS = [
  ['기본', ['wood', 'stone', 'fiber', 'clay', 'plank', 'rope', 'brick']],
  ['짐승', ['meat', 'hide', 'leather', 'fang', 'bone', 'feather', 'claw', 'scale', 'eagle_plume', 'saber_fang']],
  ['광물', ['coal', 'charcoal', 'copper_ore', 'tin_ore', 'iron_ore', 'obsidian', 'copper_ingot', 'tin_ingot', 'bronze_ingot', 'iron_ingot']],
  ['심연', ['glowcap', 'glow_silk', 'lumen', 'moon_ore', 'moon_ingot', 'abyss_heart', 'heart_charm']],
  ['음식·약', ['glow_stew', 'glow_tonic', 'berry', 'mushroom', 'cooked', 'jerky', 'bread', 'stew', 'soup', 'herb', 'poultice', 'salve', 'potion', 'seed', 'wheat', 'flour']],
  ['탄환', ['arrow', 'bronze_arrow', 'iron_arrow', 'moon_arrow']],
  ['신비', ['spirit_dust', 'star_iron', 'relic', 'pet_treat', 'star_charm']],
];
// HUD 빠른 표시용
export const INV_QUICK = ['wood', 'stone', 'fiber', 'plank', 'hide', 'coal', 'copper_ore', 'tin_ore', 'iron_ore', 'bronze_ingot', 'iron_ingot', 'meat'];

// 음식: [허기, 체력, 효과]
export const FOODS = {
  glow_stew: [75, 45, 'regen'], glowcap: [14, 6],
  stew: [60, 25, 'regen'], bread: [42, 8], cooked: [32, 10], jerky: [26, 6], soup: [34, 18, 'warm'], berry: [9, 2], mushroom: [7, 0], meat: [12, 0, 'raw'],
};
export const FOOD_ORDER = ['glow_stew', 'stew', 'bread', 'soup', 'cooked', 'jerky', 'berry', 'glowcap', 'mushroom', 'meat'];
export const MEDS = { poultice: 45, salve: 70, potion: 120, glow_tonic: 200 };

// 장비: base = 모델/동작 종류
// mine = 곡괭이 등급(0 맨손·몽둥이, 1 돌, 2 청동, 3 철), chop = 나무 채집량
export const EQUIP = {
  fist: { name: '맨손', base: 'fist', dmg: 5, mine: 0, chop: 1, tier: 0 },
  club: { name: '몽둥이', base: 'club', dmg: 15, mine: 0, chop: 2, tier: 0 },
  stone_axe: { name: '돌도끼', base: 'axe', dmg: 22, mine: 0, chop: 3, tier: 1 },
  stone_pick: { name: '돌 곡괭이', base: 'pick', dmg: 12, mine: 1, chop: 1, tier: 1 },
  stone_spear: { name: '돌창', base: 'spear', dmg: 18, mine: 0, chop: 1, tier: 1 },
  sling: { name: '투석끈', base: 'sling', dmg: 12, tier: 1 },
  bow: { name: '사냥 활', base: 'bow', dmg: 30, tier: 1 },
  obsidian_dagger: { name: '흑요석 단검', base: 'dagger', dmg: 24, chop: 1, tier: 2 },
  bronze_axe: { name: '청동 도끼', base: 'axe', dmg: 30, chop: 4, tier: 2, tint: BRONZE },
  bronze_pick: { name: '청동 곡괭이', base: 'pick', dmg: 16, mine: 2, chop: 1, tier: 2, tint: BRONZE },
  bronze_sword: { name: '청동 검', base: 'sword', dmg: 32, chop: 1, tier: 2, tint: BRONZE },
  bronze_spear: { name: '청동 창', base: 'spear', dmg: 27, chop: 1, tier: 2, tint: BRONZE },
  iron_axe: { name: '철 도끼', base: 'axe', dmg: 40, chop: 5, tier: 3, tint: IRON },
  iron_pick: { name: '철 곡괭이', base: 'pick', dmg: 22, mine: 3, chop: 1, tier: 3, tint: IRON },
  iron_sword: { name: '철 검', base: 'sword', dmg: 44, chop: 1, tier: 3, tint: IRON },
  iron_spear: { name: '철 창', base: 'spear', dmg: 37, chop: 1, tier: 3, tint: IRON },
  longbow: { name: '장궁', base: 'bow', dmg: 46, tier: 3, tint: 0x5a3a20 },
  obsidian_spear: { name: '흑요석 창', base: 'spear', dmg: 38, chop: 1, tier: 3, tint: 0x2a2038 },
  moon_sword: { name: '달은 검', base: 'sword', dmg: 62, chop: 1, tier: 4, tint: MOON },
  moon_spear: { name: '달은 창', base: 'spear', dmg: 52, chop: 1, tier: 4, tint: MOON },
  moon_pick: { name: '달은 곡괭이', base: 'pick', dmg: 30, mine: 4, chop: 2, tier: 4, tint: MOON },
  moon_bow: { name: '달은 활', base: 'bow', dmg: 64, tier: 4, tint: MOON },
  bone_club: { name: '뼈 몽둥이', base: 'club', dmg: 21, mine: 0, chop: 2, tier: 1, tint: 0xe8dcc0 },
};
export const OFFHANDS = {
  wood_shield: { name: '나무 방패', block: 0.8, tint: null }, bronze_shield: { name: '청동 방패', block: 0.88, tint: BRONZE }, iron_shield: { name: '철 방패', block: 0.94, tint: IRON },
  moon_shield: { name: '달은 방패', block: 0.97, tint: MOON }, lumen_lantern: { name: '빛수정 등', light: 2.3 },
  torch: { name: '횃불' }, lantern: { name: '등불', light: 1.6 },
};
export const ARMORS = {
  hide_armor: { name: '가죽 옷', def: 0.15, cold: 0.6 }, fur_cloak: { name: '털가죽 외투', def: 0.1, cold: 0.25 },
  leather_armor: { name: '무두질 갑옷', def: 0.28, cold: 0.55 }, bronze_armor: { name: '청동 갑옷', def: 0.42, cold: 0.6 }, iron_armor: { name: '철 갑옷', def: 0.55, cold: 0.6 }, moon_armor: { name: '달은 갑옷', def: 0.66, cold: 0.3 },
};

// 작업 장소
export const STATIONS = { bench: '작업대', furnace: '화로', anvil: '모루', pot: '조리솥', tanner: '무두질대', fire: '모닥불' };

// give: 장비 id(문자열) 또는 {아이템: 수량}. st: 필요한 작업 장소
const R = (id, name, st, cost, give, cat, desc, extra = {}) => Object.assign({ id, name, st, cost, give, cat, desc, icon: extra.icon || (typeof give === 'string' ? give.replace(/^[oap]:/, '') : Object.keys(give)[0]) }, extra);
export const RECIPES = [
  // ---- 손으로
  R('club', '몽둥이', null, { wood: 4 }, 'club', '도구', '첫 무기. 나무와 돌 채집량 2배.'),
  R('torch', '횃불', null, { wood: 1, fiber: 1 }, 'o:torch', '도구', '보조손(G). 밤길을 밝히고 늑대를 쫓는다.'),
  R('rope', '밧줄', null, { fiber: 3 }, { rope: 1 }, '재료', '섬유를 꼬아 만든다. 도구와 건축에 두루 쓰인다.'),
  R('sling', '투석끈', null, { rope: 1, hide: 1 }, 'sling', '도구', '돌을 던지는 원거리 무기.'),
  R('poultice', '약초 찜질', null, { herb: 2, berry: 1 }, { poultice: 1 }, '음식·약', 'H로 사용. 4초간 체력 45 회복.'),
  R('arrow', '돌화살 ×6', null, { wood: 1, stone: 1, feather: 1 }, { arrow: 6 }, '탄환', '깃털이 있어야 곧게 난다.', { icon: 'arrow' }),
  R('arrow2', '거친 돌화살 ×3', null, { wood: 1, stone: 1, fiber: 1 }, { arrow: 3 }, '탄환', '깃털 없이 만든 화살.', { icon: 'arrow' }),
  // ---- 작업대
  R('plank', '판자 ×2', 'bench', { wood: 2 }, { plank: 2 }, '재료', '판자 건축과 고급 도구의 재료.'),
  R('stone_axe', '돌도끼', 'bench', { wood: 2, stone: 3, rope: 1 }, 'stone_axe', '도구', '나무 3배 채집. 단단한 한 방.'),
  R('stone_pick', '돌 곡괭이', 'bench', { wood: 2, stone: 3, rope: 1 }, 'stone_pick', '도구', '구리·주석·석탄을 캘 수 있다. 돌 2배.'),
  R('stone_spear', '돌창', 'bench', { wood: 3, stone: 2, rope: 1 }, 'stone_spear', '무기', '긴 사거리 찌르기.'),
  R('bow', '사냥 활', 'bench', { wood: 4, rope: 2, hide: 1 }, 'bow', '무기', '꾹 눌러 당겼다 쏜다. 우클릭 겨누기.'),
  R('wood_shield', '나무 방패', 'bench', { plank: 4, hide: 2 }, 'o:wood_shield', '무기', '우클릭으로 막기. 정면 피해 80% 감소.'),
  R('hide_armor', '가죽 옷', 'bench', { hide: 5, rope: 1 }, 'a:hide_armor', '방어구', '피해 15% 감소, 추위 40% 감소.'),
  R('fur_cloak', '털가죽 외투', 'tanner', { hide: 6, fang: 2, rope: 2 }, 'a:fur_cloak', '방어구', '설산의 추위를 견딘다(추위 75% 감소).'),
  R('obsidian_dagger', '흑요석 단검', 'bench', { obsidian: 2, wood: 1, rope: 1 }, 'obsidian_dagger', '무기', '매우 빠른 공격. 등 뒤 2.2배, 가죽 +1.'),
  R('furnace_kit', '화로', 'bench', { stone: 12, clay: 6 }, 'p:furnace', '설치물', '광석을 녹이고 벽돌을 굽는다.', { icon: 'furnace' }),
  R('pot_kit', '조리솥', 'bench', { stone: 4, clay: 4, wood: 2 }, 'p:pot', '설치물', '스튜와 수프, 물약을 끓인다.', { icon: 'pot' }),
  R('tanner_kit', '무두질대', 'bench', { wood: 6, rope: 2 }, 'p:tanner', '설치물', '가죽을 무두질하고 외투를 만든다.', { icon: 'tanner' }),
  R('chest_kit', '나무 상자', 'bench', { plank: 6 }, 'p:chest', '설치물', '물건을 맡겨 두면 쓰러져도 잃지 않는다.', { icon: 'chest' }),
  R('farm_kit', '밭', 'bench', { wood: 2, fiber: 2 }, 'p:farm', '설치물', '밀 씨앗을 심으면 이틀 뒤 수확.', { icon: 'farm' }),
  R('totem_kit', '귀환 토템', 'bench', { plank: 4, fang: 2, rope: 1 }, 'p:totem', '설치물', '토템끼리 순간 이동(E).', { icon: 'totem' }),
  R('lantern', '등불', 'anvil', { iron_ingot: 1, coal: 1, rope: 1 }, 'o:lantern', '도구', '보조손. 횃불보다 밝고 멀리 비춘다.'),
  R('flour', '밀가루', 'bench', { wheat: 3 }, { flour: 1 }, '음식·약', '빵의 재료.'),
  // ---- 모닥불
  R('cook', '고기 굽기', 'fire', { meat: 1 }, { cooked: 1 }, '음식·약', '구운 고기: 허기 32, 체력 10.', { multi: true }),
  R('bread', '빵 굽기', 'fire', { flour: 1 }, { bread: 1 }, '음식·약', '허기 42. 든든하다.', { multi: true }),
  R('jerky', '육포', 'tanner', { meat: 2, herb: 1 }, { jerky: 3 }, '음식·약', '오래 가는 비상식량.'),
  // ---- 조리솥
  R('stew', '고기 스튜', 'pot', { cooked: 1, mushroom: 1, herb: 1 }, { stew: 2 }, '음식·약', '허기 60, 체력 25, 1분간 재생.'),
  R('soup', '버섯 수프', 'pot', { mushroom: 3, berry: 2 }, { soup: 2 }, '음식·약', '허기 34, 체력 18, 몸이 데워진다.'),
  R('salve', '상처 연고', 'pot', { herb: 3, bone: 1 }, { salve: 1 }, '음식·약', 'H로 사용. 체력 70 회복.'),
  R('potion', '치유 물약', 'pot', { herb: 3, mushroom: 2, eagle_plume: 1 }, { potion: 2 }, '음식·약', 'H로 사용. 체력 120 회복.'),
  // ---- 무두질대
  R('leather', '무두질 가죽', 'tanner', { hide: 2, bark: 0 }, { leather: 1 }, '재료', '질긴 가죽. 갑옷의 재료.'),
  R('leather_armor', '무두질 갑옷', 'tanner', { leather: 6, rope: 2, bone: 2 }, 'a:leather_armor', '방어구', '피해 28% 감소.'),
  // ---- 화로
  R('charcoal', '숯 ×2', 'furnace', { wood: 3 }, { charcoal: 2 }, '재료', '석탄 대신 연료로 쓴다.'),
  R('brick', '벽돌 ×2', 'furnace', { clay: 3, charcoal: 1 }, { brick: 2 }, '재료', '가장 단단한 벽의 재료.', { alt: { coal: 1 } }),
  R('copper_ingot', '구리 주괴', 'furnace', { copper_ore: 2, coal: 1 }, { copper_ingot: 1 }, '광물', '청동의 재료.', { alt: { charcoal: 1 } }),
  R('tin_ingot', '주석 주괴', 'furnace', { tin_ore: 2, coal: 1 }, { tin_ingot: 1 }, '광물', '청동의 재료.', { alt: { charcoal: 1 } }),
  R('bronze_ingot', '청동 주괴 ×2', 'furnace', { copper_ingot: 2, tin_ingot: 1 }, { bronze_ingot: 2 }, '광물', '구리와 주석을 섞어 녹인다.'),
  R('iron_ingot', '철 주괴', 'furnace', { iron_ore: 2, coal: 2 }, { iron_ingot: 1 }, '광물', '청동 모루로 강화된 화로가 필요하다.', { need: 'anvilBuilt' }),
  // ---- 모루
  R('anvil_kit', '모루', 'furnace', { bronze_ingot: 6, stone: 10 }, 'p:anvil', '설치물', '청동·철 도구와 갑옷을 두드려 만든다.', { icon: 'anvil' }),
  R('bronze_axe', '청동 도끼', 'anvil', { bronze_ingot: 3, plank: 2, rope: 1 }, 'bronze_axe', '도구', '나무 4배 채집.'),
  R('bronze_pick', '청동 곡괭이', 'anvil', { bronze_ingot: 3, plank: 2, rope: 1 }, 'bronze_pick', '도구', '철광석과 흑요석을 캘 수 있다.'),
  R('bronze_sword', '청동 검', 'anvil', { bronze_ingot: 4, leather: 1 }, 'bronze_sword', '무기', '빠르고 넓은 베기.'),
  R('bronze_spear', '청동 창', 'anvil', { bronze_ingot: 2, plank: 2, rope: 1 }, 'bronze_spear', '무기', '긴 사거리 찌르기.'),
  R('bronze_shield', '청동 방패', 'anvil', { bronze_ingot: 4, plank: 3 }, 'o:bronze_shield', '무기', '정면 피해 88% 감소.'),
  R('bronze_armor', '청동 갑옷', 'anvil', { bronze_ingot: 8, leather: 2 }, 'a:bronze_armor', '방어구', '피해 42% 감소.'),
  R('bronze_arrow', '청동 화살 ×8', 'anvil', { bronze_ingot: 1, wood: 2, feather: 2 }, { bronze_arrow: 8 }, '탄환', '돌화살보다 40% 강하다.', { icon: 'bronze_arrow' }),
  R('iron_axe', '철 도끼', 'anvil', { iron_ingot: 3, plank: 2, leather: 1 }, 'iron_axe', '도구', '나무 5배 채집.'),
  R('iron_pick', '철 곡괭이', 'anvil', { iron_ingot: 3, plank: 2, leather: 1 }, 'iron_pick', '도구', '무엇이든 캔다. 광물 2배.'),
  R('iron_sword', '철 검', 'anvil', { iron_ingot: 4, leather: 2 }, 'iron_sword', '무기', '가장 강한 근접 무기.'),
  R('iron_spear', '철 창', 'anvil', { iron_ingot: 3, plank: 2, rope: 1 }, 'iron_spear', '무기', '먼 곳까지 꿰뚫는다.'),
  R('iron_shield', '철 방패', 'anvil', { iron_ingot: 5, plank: 2 }, 'o:iron_shield', '무기', '정면 피해 94% 감소.'),
  R('iron_armor', '철 갑옷', 'anvil', { iron_ingot: 10, leather: 3 }, 'a:iron_armor', '방어구', '피해 55% 감소.'),
  R('longbow', '장궁', 'anvil', { plank: 4, rope: 3, iron_ingot: 1, eagle_plume: 1 }, 'longbow', '무기', '멀리, 강하게.'),
  R('iron_arrow', '철 화살 ×8', 'anvil', { iron_ingot: 1, wood: 2, feather: 2 }, { iron_arrow: 8 }, '탄환', '돌화살의 2배 위력.', { icon: 'iron_arrow' }),
  // ---- 빛나는 심연
  R('moon_ingot', '달은 주괴', 'furnace', { moon_ore: 2, lumen: 1, coal: 1 }, { moon_ingot: 1 }, '심연', '빛수정을 함께 넣어야 녹는다.', { alt: { charcoal: 1 } }),
  R('moon_pick', '달은 곡괭이', 'anvil', { moon_ingot: 3, plank: 2, glow_silk: 1 }, 'moon_pick', '심연', '심연의 광물을 두 배로 캔다.'),
  R('moon_sword', '달은 검', 'anvil', { moon_ingot: 4, leather: 1, glow_silk: 2 }, 'moon_sword', '심연', '철 검보다 40% 강하다.'),
  R('moon_spear', '달은 창', 'anvil', { moon_ingot: 3, plank: 2, glow_silk: 2 }, 'moon_spear', '심연', '길고 빠른 찌르기.'),
  R('moon_bow', '달은 활', 'anvil', { moon_ingot: 3, plank: 3, glow_silk: 4 }, 'moon_bow', '심연', '빛실 시위. 가장 강한 활.'),
  R('moon_arrow', '달은 화살 ×8', 'anvil', { moon_ingot: 1, wood: 2, feather: 2 }, { moon_arrow: 8 }, '심연', '돌화살의 2.7배 위력.', { icon: 'moon_arrow' }),
  R('moon_shield', '달은 방패', 'anvil', { moon_ingot: 4, plank: 2 }, 'o:moon_shield', '심연', '정면 피해 97% 감소.'),
  R('moon_armor', '달은 갑옷', 'anvil', { moon_ingot: 8, leather: 3, glow_silk: 4 }, 'a:moon_armor', '심연', '피해 66%, 추위 70% 감소.'),
  R('lumen_lantern', '빛수정 등', 'anvil', { iron_ingot: 1, lumen: 3, glow_silk: 1 }, 'o:lumen_lantern', '심연', '꺼지지 않는 등불. 등불보다 훨씬 밝다.'),
  R('glow_stew', '빛버섯 스튜 ×2', 'pot', { glowcap: 2, cooked: 1 }, { glow_stew: 2 }, '심연', '허기 75, 체력 45, 1분간 재생.', { icon: 'glow_stew' }),
  R('glow_tonic', '빛의 영약', 'pot', { glowcap: 2, herb: 2, lumen: 1 }, { glow_tonic: 1 }, '심연', 'H로 사용. 체력 200 회복.'),
  R('heart_charm', '심장 부적', 'anvil', { abyss_heart: 1, moon_ingot: 2, glow_silk: 2 }, { heart_charm: 1 }, '심연', '최대 체력 +30(영구). 심해의 군주가 이 소리를 두려워한다.', { icon: 'heart_charm' }),
  // ---- 추가 제작
  R('bone_club', '뼈 몽둥이', 'bench', { bone: 3, wood: 2, rope: 1 }, 'bone_club', '무기', '송곳니를 박은 묵직한 몽둥이.'),
  R('bone_arrow', '뼈 화살 ×6', 'bench', { bone: 1, wood: 1, feather: 1 }, { arrow: 6 }, '탄환', '뼈를 깎아 만든 화살촉.', { icon: 'arrow' }),
  R('roast_mush', '버섯 구이', 'fire', { mushroom: 2 }, { soup: 1 }, '음식·약', '구운 버섯 꼬치. 수프만큼은 아니어도 따뜻하다.', { icon: 'mushroom' }),
  R('berry_salve', '열매 연고', 'pot', { berry: 4, herb: 2 }, { salve: 1 }, '음식·약', '열매를 졸여 만든 연고.', { icon: 'salve' }),
  R('bread_stew', '사냥꾼 정식', 'pot', { bread: 1, cooked: 1 }, { stew: 2 }, '음식·약', '빵과 고기를 함께 끓인다.', { icon: 'stew' }),
  R('torch_bundle', '횃불 묶음 (횃불대 재료)', null, { wood: 4, fiber: 2 }, { wood: 0 }, '재료', '건축 모드의 횃불대를 바로 세울 만큼의 묶음.', { icon: 'torch', hidden: true }),
  R('charcoal_big', '숯 대량 ×6', 'furnace', { wood: 8 }, { charcoal: 6 }, '재료', '숯가마처럼 한꺼번에 굽는다.', { icon: 'charcoal' }),
  R('plank_big', '판자 대량 ×10', 'bench', { wood: 9 }, { plank: 10 }, '재료', '한꺼번에 켜면 덜 버린다.', { icon: 'plank' }),
  R('rope_big', '밧줄 대량 ×4', 'tanner', { fiber: 10 }, { rope: 4 }, '재료', '무두질대에 걸고 길게 꼰다.', { icon: 'rope' }),
  R('bronze_chain', '청동 사슬 방패 보강', 'anvil', { bronze_ingot: 2, leather: 1 }, { leather: 2 }, '재료', '남는 청동으로 가죽을 덧댄다.', { icon: 'leather', hidden: true }),
  R('iron_lantern2', '등불 (예비)', 'anvil', { iron_ingot: 1, coal: 1 }, 'o:lantern', '도구', '등불을 다시 만든다.', { icon: 'lantern', hidden: true }),
  R('fang_charm', '송곳니 부적', 'tanner', { fang: 4, rope: 1 }, { poultice: 2 }, '음식·약', '부적과 함께 약초를 싸 둔다(약초 찜질 2).', { icon: 'fang' }),
  R('feather_fletch', '깃털 고르기', null, { nest: 0, fiber: 2 }, { feather: 0 }, '재료', '', { hidden: true }),
  R('obsidian_spear', '흑요석 창', 'bench', { obsidian: 3, plank: 2, rope: 2 }, 'obsidian_spear', '무기', '검은 유리 날. 철 창 못지않다.'),
  R('obsidian_arrow', '흑요석 화살 ×8', 'bench', { obsidian: 1, wood: 2, feather: 2 }, { iron_arrow: 8 }, '탄환', '철 화살과 같은 위력.', { icon: 'iron_arrow' }),
  R('skewer', '고기 꼬치', 'fire', { meat: 2, mushroom: 1 }, { cooked: 3 }, '음식·약', '버섯을 끼워 구우면 한 점 더 나온다.', { icon: 'cooked' }),
  R('herb_tea', '약초 차', 'pot', { herb: 2, berry: 2 }, { soup: 2 }, '음식·약', '몸을 데우는 차. 수프와 같은 효과.', { icon: 'soup' }),
  R('copper_bulk', '구리 주괴 ×3', 'furnace', { copper_ore: 5, coal: 2 }, { copper_ingot: 3 }, '광물', '한꺼번에 녹이면 연료가 덜 든다.', { icon: 'copper_ingot', alt: { charcoal: 2 } }),
  R('tin_bulk', '주석 주괴 ×3', 'furnace', { tin_ore: 5, coal: 2 }, { tin_ingot: 3 }, '광물', '한꺼번에 녹이면 연료가 덜 든다.', { icon: 'tin_ingot', alt: { charcoal: 2 } }),
  R('iron_bulk', '철 주괴 ×3', 'furnace', { iron_ore: 5, coal: 4 }, { iron_ingot: 3 }, '광물', '한꺼번에 녹이면 연료가 덜 든다.', { icon: 'iron_ingot', need: 'anvilBuilt' }),
  R('bone_meal', '뼈 거름 (씨앗)', 'bench', { bone: 1, fiber: 2 }, { seed: 2 }, '재료', '뼛가루와 풀씨를 섞어 씨앗을 얻는다.', { icon: 'seed' }),
  // ---- 최종 목표
  // ---- 정령 짐승 (펫)
  R('pet_wolf', '달빛 늑대 부르기', 'bench', { fang: 3, hide: 2, berry: 4 }, 'pet:wolf', '정령', '정령 늑대가 곁에 온다. "여기서 일해"라고 하면 근처의 나무·섬유·깃털을 천천히 모아 상자에 넣는다.', { icon: 'pet_wolf' }),
  R('pet_deer', '이끼 사슴 부르기', 'bench', { herb: 4, berry: 6, rope: 2 }, 'pet:deer', '정령', '정령 사슴이 열매·약초·버섯·섬유를 모아 온다.', { icon: 'pet_deer' }),
  R('pet_boar', '바위 멧돼지 부르기', 'bench', { cooked: 3, stone: 15, hide: 3, rope: 2 }, 'pet:boar', '정령', '정령 멧돼지가 돌·점토·구리·주석·석탄을 파낸다. (화로를 지은 뒤)', { icon: 'pet_boar', need: 'furnace' }),
  R('pet_treat', '정령 과자', 'bench', { spirit_dust: 2, berry: 3 }, { pet_treat: 1 }, '정령', '펫에게 주면 기력이 가득 차고 경험치를 크게 얻는다.', { icon: 'pet_treat', multi: true }),
  R('star_charm', '별빛 부적', 'bench', { star_iron: 3, spirit_dust: 2, rope: 1 }, { star_charm: 1 }, '정령', '하늘의 쇠로 만든 부적. 지니면 최대 체력이 영구히 20 늘어난다 (한 번만).', { icon: 'star_charm' }),
  R('sail', '돛', 'tanner', { leather: 8, rope: 6, eagle_plume: 1 }, { sail: 1 }, '여정', '큰 카누에 달 돛.', { icon: 'sail' }),
];
ITEMS.sail = '돛'; ITEMS.bark = '나무껍질';
// 무두질 가죽: 나무껍질은 쓰지 않음 (0) → 정리
RECIPES.find(r => r.id === 'leather').cost = { hide: 2, wood: 1 };
RECIPES.find(r => r.id === 'leather').give = { leather: 2 }; RECIPES.find(r => r.id === 'leather').name = '무두질 가죽 ×2';
export const RECIPES_VISIBLE = () => RECIPES.filter(r => !r.hidden);
export const RECIPE_CATS = ['전체', '도구', '무기', '방어구', '재료', '광물', '음식·약', '탄환', '설치물', '정령', '심연', '여정'];

// 설치물 (건축 모드 슬롯이 아닌 아이템으로 설치)
export const PLACEABLE = { furnace: '화로', pot: '조리솥', tanner: '무두질대', chest: '나무 상자', farm: '밭', totem: '귀환 토템', anvil: '모루' };
