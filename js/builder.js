// ===== builder.js — '내 애니메이션' 만들기 시트(단계 목록 + 반복 미리보기) =====
import { h, icon, openSheet } from './ui.js';
import { LedRenderer } from './renderer.js';
import { normalize } from './storage.js';
import { loadBoardFonts } from './fonts.js';
import { STEP_TYPES, STEP_GROUPS, STEP_COLORS, MAX_STEPS, newStep, normalizeSeq } from './sequence.js';

const SWATCH = ['#ffffff', '#ff3030', '#ff6a00', '#ffe600', '#39ff14', '#00e5ff', '#2f8bff', '#c026ff', '#ff2d95'];
const GROUP_OF = (type) => STEP_TYPES[type].g;
const durText = (st) => st.dur > 0 ? `${st.dur}초` : (STEP_TYPES[st.type].g === 'move' ? '한 바퀴' : '끝까지');

/**
 * @param {{seq?:object, base:object, prefs:object}} o base: 미리보기에 쓸 칸 설정(보드 설정 포함)
 * @returns {Promise<{seq:object, apply:boolean}|null>}
 */
export async function openBuilder({ seq, base, prefs }) {
  const draft = seq ? JSON.parse(JSON.stringify(seq)) : { id: '', name: '', repeat: 0, trans: 'cut', steps: [newStep('in_right'), newStep('wave'), newStep('out_left')] };
  if (!draft.name) draft.name = '';
  let open = -1; // 펼친 단계

  /* 미리보기 */
  const canvas = h('canvas', { class: 'rec-canvas', 'aria-label': '애니메이션 미리보기' });
  const r = new LedRenderer(canvas, { maxDpr: 2 });
  r.setPrefs({ grid: prefs.grid });
  const sample = base.mode === 'text' && base.text.trim() ? base : { ...base, mode: 'text', text: '빛글 LED' };
  const previewSettings = () => normalize({ ...sample, layout: 'single', zones: [], anim: { ...draft, name: draft.name || '미리보기', repeat: 0 } });
  const stepNow = h('span', { class: 'bld-now' });
  r.onFrame = () => {
    const info = r.seqInfo(0);
    const k = info ? info.step : -1;
    for (const li of list.children) li.classList.toggle('playing', Number(li.dataset.i) === k);
    stepNow.textContent = k >= 0 && draft.steps[k] ? `${k + 1}단계 · ${STEP_TYPES[draft.steps[k].type].n}` : '';
  };
  const refreshPreview = () => { r.setSettings(previewSettings()); r.resetTime(); };
  loadBoardFonts(sample).then(() => r.invalidate());

  /* 이름 */
  const name = h('input', { type: 'text', value: draft.name, maxlength: '30', placeholder: '이름 (예: 등장→물결→퇴장)', 'aria-label': '애니메이션 이름', enterkeyhint: 'done' });
  name.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); name.blur(); } });
  name.addEventListener('input', () => { draft.name = name.value; });

  /* 반복·전환 */
  const repOut = h('b');
  const optBox = h('div', { class: 'bld-opts' });
  function renderOpts() {
    repOut.textContent = String(draft.repeat || 1);
    optBox.replaceChildren(
      h('div', { class: 'row' }, h('span', { class: 'lbl' }, '반복'),
        h('div', { class: 'bld-inline' },
          h('div', { class: 'mini-seg' },
            h('button', { type: 'button', class: draft.repeat === 0 ? 'on' : '', onclick: () => { draft.repeat = 0; renderOpts(); refreshPreview(); } }, '무한'),
            h('button', { type: 'button', class: draft.repeat > 0 ? 'on' : '', onclick: () => { if (!draft.repeat) draft.repeat = 3; renderOpts(); refreshPreview(); } }, '횟수')),
          draft.repeat > 0 ? h('div', { class: 'stepper' },
            h('button', { type: 'button', 'aria-label': '반복 줄이기', onclick: () => { draft.repeat = Math.max(1, draft.repeat - 1); renderOpts(); } }, icon('minus')),
            repOut,
            h('button', { type: 'button', 'aria-label': '반복 늘리기', onclick: () => { draft.repeat = Math.min(99, draft.repeat + 1); renderOpts(); } }, icon('plus'))) : null)),
      h('div', { class: 'row' }, h('span', { class: 'lbl' }, '단계 전환'),
        h('div', { class: 'mini-seg' },
          h('button', { type: 'button', class: draft.trans === 'cut' ? 'on' : '', onclick: () => { draft.trans = 'cut'; renderOpts(); refreshPreview(); } }, '바로'),
          h('button', { type: 'button', class: draft.trans === 'smooth' ? 'on' : '', onclick: () => { draft.trans = 'smooth'; renderOpts(); refreshPreview(); } }, '부드럽게'))),
    );
    if (draft.repeat > 0) optBox.append(h('p', { class: 'hint' }, `${draft.repeat}번 재생한 뒤 마지막 장면에서 멈춰요. 미리보기는 계속 반복해요.`));
  }

  /* 단계 목록 */
  const list = h('ol', { class: 'bld-steps' });
  const addBtn = h('button', { type: 'button', class: 'btn-wide', onclick: () => {
    if (draft.steps.length >= MAX_STEPS) return;
    const at = open >= 0 ? open + 1 : draft.steps.length;
    draft.steps.splice(at, 0, newStep('hold'));
    open = at; renderSteps(); refreshPreview();
    setTimeout(() => list.children[at] && list.children[at].scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 30);
  } }, icon('plus'), '단계 추가');

  const slider = (label, min, max, step, val, fmt, on) => {
    const out = h('output', {}, fmt(val));
    const inp = h('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(val), 'aria-label': label });
    const fill = () => inp.style.setProperty('--p', ((Number(inp.value) - min) / (max - min) * 100) + '%');
    fill();
    inp.addEventListener('input', () => { fill(); out.textContent = fmt(Number(inp.value)); on(Number(inp.value)); });
    inp.addEventListener('change', refreshPreview);
    return h('label', { class: 'slider' }, h('span', {}, label), inp, out);
  };

  function stepEditor(st, i) {
    const T = STEP_TYPES[st.type];
    const upd = (patch, rerender = true) => { Object.assign(st, patch); if (rerender) renderSteps(); };
    const types = STEP_GROUPS.map(g => h('div', { class: 'bld-group' },
      h('span', { class: 'bld-gname g-' + g.id }, g.n),
      h('div', { class: 'chips' }, Object.entries(STEP_TYPES).filter(([, v]) => v.g === g.id).map(([k, v]) =>
        h('button', { type: 'button', class: 'chip' + (st.type === k ? ' on' : ''), onclick: () => {
          const auto = STEP_TYPES[k].auto;
          upd({ type: k, dur: auto ? (st.dur > 0 && STEP_TYPES[st.type].auto ? st.dur : 0) : (st.dur > 0 ? st.dur : 2) });
          refreshPreview();
        } }, v.n)))));
    const durRow = [];
    if (T.auto) durRow.push(h('div', { class: 'row' }, h('span', { class: 'lbl' }, '길이'),
      h('div', { class: 'mini-seg' },
        h('button', { type: 'button', class: st.dur === 0 ? 'on' : '', onclick: () => { upd({ dur: 0 }); refreshPreview(); } }, T.g === 'move' ? '한 바퀴' : '끝까지'),
        h('button', { type: 'button', class: st.dur > 0 ? 'on' : '', onclick: () => { upd({ dur: st.dur > 0 ? st.dur : 2 }); refreshPreview(); } }, '초 지정'))));
    if (!T.auto || st.dur > 0) durRow.push(slider('시간', 0.2, 10, 0.1, st.dur || 2, v => v.toFixed(1) + '초', v => { st.dur = v; syncHead(); }));
    const colorRow = h('div', { class: 'row' }, h('span', { class: 'lbl' }, '글자색'),
      h('div', { class: 'mini-seg' }, Object.entries(STEP_COLORS).map(([k, n]) =>
        h('button', { type: 'button', class: st.color === k ? 'on' : '', onclick: () => { upd({ color: k }); refreshPreview(); } }, n))));
    let colorPick = null;
    if (st.color === 'solid') {
      const picker = h('input', { type: 'color', value: st.colorVal, 'aria-label': '단계 글자색 직접 고르기' });
      picker.addEventListener('change', () => { upd({ colorVal: picker.value }); refreshPreview(); });
      colorPick = h('div', { class: 'swatches' },
        h('label', { class: 'custom bld-picker', 'aria-label': '직접 고르기' }, icon('plus'), picker),
        SWATCH.map(c => h('button', { type: 'button', class: st.colorVal === c ? 'on' : '', style: { background: c }, 'aria-label': c, onclick: () => { upd({ colorVal: c }); refreshPreview(); } })));
    }
    const syncHead = () => { const li = list.children[i]; if (li) li.querySelector('.bld-dur').textContent = durText(st); };
    return h('div', { class: 'bld-edit' },
      types, durRow,
      slider('속도', 1, 10, 1, st.speed, v => String(v), v => { st.speed = v; syncHead(); }),
      T.fx ? slider('강도', 0, 100, 5, st.strength, v => v + '%', v => { st.strength = v; }) : null,
      colorRow, colorPick,
      h('div', { class: 'row' }, h('span', { class: 'lbl' }, '이 단계 동안 깜빡임'),
        h('button', { type: 'button', class: 'switch', role: 'switch', 'aria-checked': String(st.blink), 'aria-label': '이 단계 깜빡임', onclick: () => { upd({ blink: !st.blink }); refreshPreview(); } }, h('i'))));
  }

  function renderSteps() {
    const n = draft.steps.length;
    list.replaceChildren(...draft.steps.map((st, i) => {
      const T = STEP_TYPES[st.type];
      const colorTag = st.color === 'keep' ? null : h('i', { class: 'bld-color c-' + st.color, style: st.color === 'solid' ? { background: st.colorVal } : null, title: STEP_COLORS[st.color] });
      const move = (j) => { [draft.steps[i], draft.steps[j]] = [draft.steps[j], draft.steps[i]]; if (open === i) open = j; else if (open === j) open = i; renderSteps(); refreshPreview(); };
      return h('li', { class: 'bld-step' + (open === i ? ' open' : ''), 'data-i': String(i) },
        h('div', { class: 'bld-head' },
          h('button', { type: 'button', class: 'bld-main', 'aria-expanded': String(open === i), 'aria-label': `${i + 1}단계 ${T.n} 편집`, onclick: () => { open = open === i ? -1 : i; renderSteps(); } },
            h('span', { class: 'bld-no' }, String(i + 1)),
            h('span', { class: 'bld-gtag g-' + T.g }, STEP_GROUPS.find(g => g.id === T.g).n),
            h('span', { class: 'bld-name' }, T.n),
            colorTag, st.blink ? h('span', { class: 'bld-blink', title: '깜빡임' }, '✦') : null,
            h('span', { class: 'bld-dur' }, durText(st))),
          h('div', { class: 'bld-acts' },
            h('button', { type: 'button', 'aria-label': `${i + 1}단계 위로`, disabled: i === 0, onclick: () => move(i - 1) }, icon('up')),
            h('button', { type: 'button', 'aria-label': `${i + 1}단계 아래로`, disabled: i === n - 1, onclick: () => move(i + 1) }, icon('down')),
            h('button', { type: 'button', 'aria-label': `${i + 1}단계 복제`, disabled: n >= MAX_STEPS, onclick: () => { draft.steps.splice(i + 1, 0, { ...st }); open = i + 1; renderSteps(); refreshPreview(); } }, icon('copy')),
            h('button', { type: 'button', 'aria-label': `${i + 1}단계 삭제`, disabled: n <= 1, onclick: () => { draft.steps.splice(i, 1); if (open >= draft.steps.length) open = -1; else if (open > i) open--; else if (open === i) open = -1; renderSteps(); refreshPreview(); } }, icon('trash')))),
        open === i ? stepEditor(st, i) : null);
    }));
    addBtn.disabled = n >= MAX_STEPS;
    addBtn.lastChild.textContent = n >= MAX_STEPS ? `단계는 ${MAX_STEPS}개까지` : '단계 추가';
  }

  renderOpts(); renderSteps(); refreshPreview();
  r.start();
  const v = await openSheet({
    title: seq && seq.id ? '애니메이션 편집' : '새 애니메이션 만들기',
    body: [
      h('div', { class: 'bld-preview' }, canvas, stepNow),
      name, optBox,
      h('div', { class: 'bld-list-head' }, h('b', {}, '단계'), h('span', { class: 'hint' }, '눌러서 효과·길이·색을 바꿔요')),
      list, addBtn,
    ],
    actions: [{ label: '취소', value: '' }, { label: '저장', value: 'save' }, { label: '저장하고 적용', value: 'apply', kind: 'primary' }],
  });
  r.destroy();
  if (v !== 'save' && v !== 'apply') return null;
  const out = normalizeSeq({ ...draft, name: draft.name.trim() || draft.steps.map(st => STEP_TYPES[st.type].n.split(' ')[0]).slice(0, 3).join('→') });
  return out ? { seq: out, apply: v === 'apply' } : null;
}
