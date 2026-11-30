// 마우스만으로 고르는 부품들. 모든 선택 버튼은 aria-pressed 로 상태를 알린다.
import { el } from '../ui.js';

/**
 * 누르는 칩 묶음.
 * options: ['값'] 또는 [['값','보이는 글']] · value: 문자열(하나 고르기) 또는 배열(여러 개)
 * onChange(새 값). custom 을 주면 "+ 직접 추가" 로 목록에 없는 것을 넣을 수 있다.
 */
export function chips({ options, value, onChange, label, custom }) {
  const multi = Array.isArray(value);
  let current = multi ? [...value] : value;
  const box = el('div', { class: 'chips', role: 'group' });
  if (label) box.setAttribute('aria-label', label);
  const all = options.map((o) => (Array.isArray(o) ? o : [o, o]));
  for (const picked of multi ? current : [current]) {
    if (picked && !all.some(([v]) => v === picked)) all.push([picked, picked]);
  }
  const paint = () => {
    for (const button of box.querySelectorAll('button[data-v]')) {
      button.setAttribute('aria-pressed', String(multi ? current.includes(button.dataset.v) : current === button.dataset.v));
    }
  };
  const make = ([v, text]) => {
    const button = el('button', { type: 'button', class: 'chip', onclick: () => {
      current = multi ? (current.includes(v) ? current.filter((x) => x !== v) : [...current, v]) : v;
      paint();
      onChange(multi ? [...current] : current);
    } }, text);
    button.dataset.v = v;
    return button;
  };
  box.append(...all.map(make));
  if (custom) {
    const add = el('button', { type: 'button', class: 'chip ghosted', onclick: () => {
      const input = el('input', { class: 'chip-input', placeholder: custom, maxLength: 60 });
      const done = () => {
        const v = input.value.trim();
        input.replaceWith(add);
        if (!v) return;
        if (!box.querySelector(`[data-v="${CSS.escape(v)}"]`)) box.insertBefore(make([v, v]), add);
        current = multi ? [...new Set([...current, v])] : v;
        paint();
        onChange(multi ? [...current] : current);
      };
      input.onkeydown = (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); done(); } if (ev.key === 'Escape') { input.value = ''; done(); } };
      input.onblur = done;
      add.replaceWith(input);
      input.focus();
    } }, '+ 직접 추가');
    box.append(add);
  }
  paint();
  return box;
}

export const field = (title, node, hint) => el('section', { class: 'field' }, el('h3', {}, title), hint ? el('p', { class: 'sub' }, hint) : null, node);

export const skeleton = (n = 3) => el('div', { 'aria-hidden': 'true' }, Array.from({ length: n }, () => el('div', { class: 'skeleton' })));

export const empty = (text, action) => el('div', { class: 'empty' }, el('p', {}, text), action || null);

export const button = (text, onclick, cls = 'btn') => el('button', { type: 'button', class: cls, onclick }, text);

/** 짧은 알림. 화면 읽기 도구도 읽는다. */
export function toast(text) {
  const box = document.getElementById('toast');
  box.textContent = text;
  box.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => box.classList.remove('show'), 2400);
}

export const go = (hash) => { if (location.hash === hash) dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = hash; };
