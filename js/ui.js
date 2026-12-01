// ===== ui.js — DOM 도우미, 토스트, 시트(대화상자) =====

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/** 간단한 요소 생성기: h('button', {class:'x', onclick}, '내용', child) */
export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'html') el.innerHTML = v;
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return el;
}
export const icon = (name, cls) => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  if (cls) s.setAttribute('class', cls);
  const u = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  u.setAttribute('href', '#i-' + name);
  s.append(u);
  return s;
};

/* ---------- 토스트 ---------- */
let toastTimer = 0;
export function toast(msg, ms = 2300) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

/* ---------- 시트 ---------- */
const sheet = $('#sheet');
let resolver = null;
sheet.addEventListener('close', () => {
  if (sheet.open) return; // 다른 시트로 바로 바뀐 경우
  const r = resolver; resolver = null;
  if (r) r(sheet.returnValue);
});
sheet.addEventListener('click', (e) => { if (e.target === sheet) sheet.close(''); }); // 바깥(배경) 누르면 닫기

/**
 * @param {{title:string, body?:Node|Node[]|string, actions?:Array<{label:string,value:string,kind?:string}>, focus?:HTMLElement}} o
 * @returns {Promise<string>} 누른 버튼의 value(닫으면 '')
 */
export function openSheet({ title, body, actions = [], focus }) {
  if (resolver) { const r = resolver; resolver = null; r(''); }
  if (sheet.open) sheet.close('');
  $('#sheetTitle').textContent = title || '';
  const b = $('#sheetBody');
  b.replaceChildren();
  if (typeof body === 'string') b.append(h('p', {}, body));
  else if (Array.isArray(body)) b.append(...body.filter(Boolean));
  else if (body) b.append(body);
  const a = $('#sheetActions');
  a.replaceChildren(...actions.map(x => h('button', { type: 'submit', value: x.value, class: x.kind || '' }, x.label)));
  a.hidden = !actions.length;
  sheet.returnValue = '';
  try { sheet.showModal(); } catch { sheet.setAttribute('open', ''); }
  if (focus) setTimeout(() => focus.focus(), 50);
  return new Promise(res => { resolver = res; });
}
export const closeSheet = (v = '') => { if (sheet.open) sheet.close(v); };

export async function askText(title, value = '', placeholder = '') {
  const input = h('input', { type: 'text', value, placeholder, maxlength: '40', enterkeyhint: 'done', 'aria-label': title });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); closeSheet('ok'); } });
  const v = await openSheet({ title, body: input, focus: input, actions: [{ label: '취소', value: '' }, { label: '확인', value: 'ok', kind: 'primary' }] });
  return v === 'ok' ? input.value.trim() : null;
}
export async function confirmSheet(title, msg, okLabel = '확인', danger = false) {
  const v = await openSheet({ title, body: msg, actions: [{ label: '취소', value: '' }, { label: okLabel, value: 'ok', kind: danger ? 'danger' : 'primary' }] });
  return v === 'ok';
}
export function infoSheet(title, msg) {
  return openSheet({ title, body: msg, actions: [{ label: '확인', value: 'ok', kind: 'primary' }] });
}
/** 메뉴: items [{label, value, icon, danger}] */
export function menuSheet(title, items) {
  const menu = h('div', { class: 'menu' }, items.filter(Boolean).map(it =>
    h('button', { type: 'button', class: it.danger ? 'danger' : '', onclick: () => closeSheet(it.value) }, it.icon ? icon(it.icon) : null, it.label)));
  return openSheet({ title, body: menu });
}
