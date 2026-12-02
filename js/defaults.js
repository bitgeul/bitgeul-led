// ===== defaults.js — '내 기본값' 항목 묶음·이름·사람이 읽는 값 표시 =====
import { fontLabel, weightName } from './fonts.js';

/**
 * 설정 묶음(한 곳에서 정의). 편집 화면 고급 탭(font/anim/color/led)의
 * '이 탭 설정을 기본값으로'·'기본값 불러오기'와 기본값 관리 시트가 모두 이 목록을 쓴다.
 * 같은 키가 여러 묶음에 들어갈 수 있다(예: motion은 편집 기본·애니메이션 모두에 있음).
 */
export const DEFAULT_GROUPS = [
  { id: 'quick', name: '편집 기본', keys: ['text', 'motion', 'speed', 'color', 'bg', 'blink', 'size'] },
  { id: 'font', name: '글꼴', keys: ['font', 'weight', 'italic', 'letterSpacing', 'lineHeight'] },
  { id: 'anim', name: '애니메이션', keys: ['motion', 'speed', 'effect', 'effectStrength', 'effectSpeed', 'blink', 'blinkRate', 'particles', 'particleAmount'] },
  { id: 'color', name: '색상·효과', keys: ['colorMode', 'color', 'gradA', 'gradB', 'gradC', 'gradStops', 'gradAngle', 'palette', 'colorSpeed',
    'bgMode', 'bg', 'bg2', 'bgAngle', 'outline', 'outlineColor', 'outlineWidth', 'shadow', 'shadowColor', 'shadowBlur', 'shadowOffset'] },
  { id: 'led', name: 'LED', keys: ['dot', 'rows', 'gap', 'glow', 'bgDots', 'bgDotLevel', 'crisp', 'scanline'] },
  { id: 'clock', name: '시계·타이머', keys: ['mode', 'clockSeconds', 'clock24', 'clockDate', 'countdownMin', 'countdownSec', 'countdownEnd'] },
];
export const groupKeys = (id) => (DEFAULT_GROUPS.find(g => g.id === id) || { keys: [] }).keys;

/** 관리 시트용: 각 키를 처음 나오는 묶음에 한 번만 둔다. */
export function managerGroups() {
  const seen = new Set();
  return DEFAULT_GROUPS.map(g => ({ ...g, keys: g.keys.filter(k => !seen.has(k) && seen.add(k)) }));
}

export const KEY_LABEL = {
  mode: '표시 모드', text: '문구',
  clockSeconds: '시계 초 표시', clock24: '시계 24시간', clockDate: '시계 날짜 표시',
  countdownMin: '타이머 분', countdownSec: '타이머 초', countdownEnd: '타이머 종료 문구',
  font: '글꼴', weight: '글자 굵기', italic: '기울임', size: '글자 크기', letterSpacing: '글자 간격', lineHeight: '줄 간격',
  motion: '움직임', speed: '속도', effect: '글자 효과', effectStrength: '효과 강도', effectSpeed: '효과 속도',
  blink: '깜빡임', blinkRate: '깜빡임 빠르기',
  colorMode: '글자 색 방식', color: '글자색', gradA: '첫째 색', gradB: '둘째 색', gradC: '셋째 색',
  gradStops: '색 개수', gradAngle: '그라데이션 방향', palette: '팔레트', colorSpeed: '색 변화 속도',
  bgMode: '배경 방식', bg: '배경색', bg2: '배경 두 번째 색', bgAngle: '배경 방향',
  outline: '외곽선', outlineColor: '외곽선 색', outlineWidth: '외곽선 두께',
  shadow: '그림자', shadowColor: '그림자 색', shadowBlur: '그림자 흐림', shadowOffset: '그림자 거리',
  particles: '배경 파티클', particleAmount: '파티클 양',
  dot: '점 모양', rows: '해상도(세로 점)', gap: '점 간격', glow: '빛 번짐',
  bgDots: '꺼진 점 표시', bgDotLevel: '꺼진 점 밝기', crisp: '선명한 LED', scanline: '스캔라인(CRT)',
};

export const PALETTE_LABEL = { neon: '네온', pastel: '파스텔', fire: '불꽃', ocean: '바다', candy: '캔디', rgb: 'RGB', custom: '내 색' };
const ENUM_LABEL = {
  mode: { text: '문구', clock: '시계', countdown: '타이머' },
  motion: { left: '왼쪽', right: '오른쪽', up: '위로', down: '아래로', static: '정지', bounce: '좌우 왕복', slide: '슬라이드 인' },
  effect: { none: '없음', wave: '물결', jump: '통통 점프', shake: '흔들림', pulse: '펄스·줌', fade: '페이드', flip: '뒤집기', swing: '시소', flicker: '네온 깜빡임', typewriter: '타자기' },
  colorMode: { solid: '단색', gradient: '그라데이션', rainbow: '무지개', flow: '색 흐름', perchar: '글자별 색', cycle: '글자별 순환' },
  palette: PALETTE_LABEL,
  bgMode: { solid: '단색', gradient: '그라데이션' },
  particles: { none: '없음', hearts: '하트', stars: '별', sparkle: '반짝이', snow: '눈', confetti: '색종이' },
  dot: { circle: '원형', square: '사각', none: '없음(부드럽게)' },
  gradStops: { 2: '2색', 3: '3색' },
};
const PCT = new Set(['size', 'letterSpacing', 'lineHeight', 'effectStrength', 'effectSpeed', 'colorSpeed', 'particleAmount', 'gap', 'glow', 'bgDotLevel', 'outlineWidth', 'shadowBlur', 'shadowOffset']);
export const isColorKey = (k) => ['color', 'bg', 'bg2', 'gradA', 'gradB', 'gradC', 'outlineColor', 'shadowColor'].includes(k);

/** 값 → 사람이 읽는 한국어. */
export function valueText(k, v) {
  if (ENUM_LABEL[k]) return ENUM_LABEL[k][v] ?? String(v);
  if (typeof v === 'boolean') return v ? '켬' : '끔';
  if (k === 'font') return fontLabel(v);
  if (k === 'weight') return `${weightName(v)} ${v}/9`;
  if (isColorKey(k)) return String(v).toUpperCase();
  if (k === 'text' || k === 'countdownEnd') {
    const one = String(v).replace(/\s*\n\s*/g, ' ⏎ ').trim();
    return one ? `“${[...one].slice(0, 18).join('')}${[...one].length > 18 ? '…' : ''}”` : '(빈 문구)';
  }
  if (PCT.has(k)) return v + '%';
  if (k === 'gradAngle' || k === 'bgAngle') return v + '°';
  if (k === 'blinkRate') return v + '회/초';
  if (k === 'rows') return v + '줄';
  if (k === 'speed') return v + ' / 10';
  if (k === 'countdownMin') return v + '분';
  if (k === 'countdownSec') return v + '초';
  return String(v);
}
