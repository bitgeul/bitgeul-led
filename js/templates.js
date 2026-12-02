// ===== templates.js — 기본 제공 템플릿(모두 검정 배경) =====
// 칸 나누기 템플릿: 첫째 칸은 s의 맨 위 필드, 둘째·셋째 칸은 s.zones[]
import { BUILTIN_SEQS } from './sequence.js';
const seq = (id) => BUILTIN_SEQS.find(q => q.id === id);

export const TEMPLATES = [
  {
    id: 'welcome2', name: '환영 + 이름', tag: '칸 나누기 · 위 고정 / 아래 흐름',
    s: { layout: 'tb', ratio1: 42, divider: true, dividerColor: '#ffb224', rows: 36, glow: 45,
      text: 'WELCOME', font: 'Orbitron', bold: true, color: '#ffffff', motion: 'static', size: 88, letterSpacing: 8,
      zones: [{ text: '김빛글 님 환영합니다 ✈️', font: 'Jua', color: '#ffd400', motion: 'left', speed: 5, size: 86 }] },
  },
  {
    id: 'clockmsg', name: '시계 + 문구', tag: '칸 나누기 · 위 시계 / 아래 문구',
    s: { layout: 'tb', ratio1: 55, divider: true, dividerColor: '#2a2a2a', rows: 36, glow: 55,
      mode: 'clock', clockSeconds: true, font: 'Orbitron', bold: true, color: '#00e5ff', motion: 'static', size: 86,
      zones: [{ text: '오늘도 좋은 하루 보내세요 ☀️', font: 'Gowun Dodum', bold: true, color: '#ffb000', motion: 'left', speed: 4, size: 84 }] },
  },
  {
    id: 'grad3', name: '졸업 축하 3칸', tag: '칸 나누기 · 내 애니메이션',
    s: { layout: 'tmb', ratio1: 28, ratio2: 26, divider: false, rows: 44, glow: 50,
      text: '🎓 졸업을 축하해요 🎓', font: 'Do Hyeon', colorMode: 'rainbow', motion: 'static', size: 86,
      zones: [
        { text: '홍길동', font: 'Black Han Sans', color: '#ffe600', anim: seq('b-party'), size: 92, particles: 'sparkle', particleAmount: 40 },
        { text: '앞날을 응원합니다 · 2026', font: 'Jua', color: '#7cf3ff', motion: 'left', speed: 4, size: 84 },
      ] },
  },
  {
    id: 'shopsplit', name: '가게 메뉴판', tag: '칸 나누기 · 위 + 아래 좌우',
    s: { layout: 'tlr', ratio1: 50, ratio2: 45, divider: true, dividerColor: '#4a4a4a', rows: 40, glow: 60,
      text: 'OPEN 영업중', font: 'Black Han Sans', color: '#ff2a4f', motion: 'static', effect: 'flicker', effectStrength: 55, effectSpeed: 35,
      zones: [
        { text: '☕ 2,500원', font: 'Do Hyeon', color: '#ffffff', motion: 'static', size: 80 },
        { text: '오늘의 커피 할인 중!', font: 'Jua', color: '#ffd400', motion: 'left', speed: 4, size: 80 },
      ] },
  },
  {
    id: 'seqdrop', name: '떨어지고 흩어지기', tag: '내 애니메이션 예시',
    s: { text: '놀러 오세요!', font: 'Jua', color: '#39ff14', anim: seq('b-drop'), glow: 50, rows: 30 },
  },
  {
    id: 'concert', name: '콘서트 응원', tag: '하트 · 펄스',
    s: { text: '사랑해💖', font: 'Jua', color: '#ff3d9a', motion: 'left', speed: 4, effect: 'pulse', effectStrength: 60,
      particles: 'hearts', particleAmount: 45, glow: 55, rows: 28 },
  },
  {
    id: 'taxi', name: '택시 잡기', tag: '깜빡임 · 정지',
    s: { text: 'TAXI!', font: 'Bungee', color: '#ffd400', motion: 'static', blink: true, blinkRate: 1.6, size: 86,
      dot: 'square', glow: 45, rows: 24 },
  },
  {
    id: 'birthday', name: '생일 축하', tag: '무지개 · 물결',
    s: { text: '🎂 생일 축하해! 🎉', font: 'Jua', colorMode: 'rainbow', motion: 'left', speed: 4, effect: 'wave',
      effectStrength: 55, effectSpeed: 45, particles: 'confetti', particleAmount: 40, glow: 40 },
  },
  {
    id: 'airport', name: '공항 픽업', tag: '사각 점 · 스크롤',
    s: { text: 'WELCOME ✈️ 환영합니다', font: 'Orbitron', bold: true, color: '#ffffff', motion: 'left', speed: 5,
      dot: 'square', gap: 22, glow: 25, rows: 30 },
  },
  {
    id: 'open', name: '가게 영업중', tag: '네온 깜빡임',
    s: { text: 'OPEN 영업중', font: 'Black Han Sans', color: '#ff2a4f', motion: 'static', effect: 'flicker',
      effectStrength: 60, effectSpeed: 35, glow: 70, rows: 30 },
  },
  {
    id: 'exam', name: '시험 응원', tag: '그라데이션 · 점프',
    s: { text: '수능 대박 🔥 할 수 있다!', font: 'Do Hyeon', colorMode: 'gradient', gradA: '#ff6a00', gradB: '#ffe600',
      gradAngle: 90, motion: 'left', speed: 5, effect: 'jump', effectStrength: 55, effectSpeed: 50, glow: 40 },
  },
  {
    id: 'wedding', name: '결혼 축하', tag: '골드 · 반짝이',
    s: { text: '결혼 축하해요 💍', font: 'Jua', colorMode: 'gradient', gradA: '#fff1b8',
      gradB: '#d4a017', gradC: '#fff1b8', gradStops: 3, gradAngle: 90, motion: 'slide', speed: 4, effect: 'fade',
      effectStrength: 25, effectSpeed: 20, particles: 'sparkle', particleAmount: 60, glow: 50, rows: 32 },
  },
  {
    id: 'party', name: '무지개 파티', tag: '색 흐름 · 왕복',
    s: { text: 'PARTY TIME 🌈', font: 'Bungee', colorMode: 'flow', colorSpeed: 60, motion: 'bounce', speed: 5,
      effect: 'shake', effectStrength: 25, effectSpeed: 40, particles: 'stars', particleAmount: 40, glow: 55 },
  },
  {
    id: 'beginner', name: '초보운전', tag: '자동차 · 거울',
    s: { text: '초보운전 😅', font: 'Do Hyeon', color: '#7cff4d', motion: 'static', effect: 'swing',
      effectStrength: 40, effectSpeed: 25, glow: 45, rows: 26 },
  },
  {
    id: 'thanks', name: '양보 감사', tag: '자동차 · 스크롤',
    s: { text: '양보 감사합니다 🙏', font: 'Gowun Dodum', bold: true, color: '#00e5ff', motion: 'left', speed: 4, glow: 45 },
  },
  {
    id: 'sos', name: '도와주세요', tag: '긴급 · 깜빡임',
    s: { text: 'SOS 도와주세요', font: 'Noto Sans KR', bold: true, color: '#ff1a1a', motion: 'left', speed: 6,
      blink: true, blinkRate: 3, glow: 60 },
  },
  {
    id: 'retro', name: '레트로 게임', tag: '타자기 · CRT',
    s: { text: 'GAME OVER\nINSERT COIN', font: 'Press Start 2P', color: '#39ff14', motion: 'static', effect: 'typewriter',
      effectSpeed: 45, size: 70, lineHeight: 140, dot: 'square', gap: 12, scanline: true, glow: 40, rows: 40 },
  },
  {
    id: 'clock', name: '네온 시계', tag: '시계 모드',
    s: { mode: 'clock', font: 'Orbitron', bold: true, color: '#00e5ff', motion: 'static', glow: 70, rows: 36, letterSpacing: 10,
      clockSeconds: true },
  },
  {
    id: 'countdown', name: '카운트다운', tag: '타이머 모드',
    s: { mode: 'countdown', countdownMin: 3, countdownSec: 0, countdownEnd: '시작! 🎉', font: 'VT323', color: '#ffb000',
      motion: 'static', size: 90, glow: 55, rows: 30 },
  },
  {
    id: 'cheer', name: '응원 함성', tag: '글자별 색 · 뒤집기',
    s: { text: '파이팅!! 💪', font: 'Gugi', colorMode: 'cycle', palette: 'neon', colorSpeed: 50, motion: 'static',
      effect: 'flip', effectStrength: 100, effectSpeed: 30, glow: 50, particles: 'sparkle', particleAmount: 40 },
  },
  {
    id: 'snow', name: '메리 크리스마스', tag: '눈 · 그라데이션',
    s: { text: 'Merry Christmas 🎄', font: 'Pacifico', colorMode: 'gradient', gradA: '#ff3b3b', gradB: '#3dff6e',
      gradAngle: 90, motion: 'left', speed: 4, particles: 'snow', particleAmount: 55, glow: 40, rows: 34 },
  },
];
