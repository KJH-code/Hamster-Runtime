import type { GameSettings } from '../../game/contract';
import { paintRoom } from '../art';
import { header } from '../common';
import { button, h } from '../dom';
import type { Nav, Screen } from '../nav';
import { getSave, resetSave, setSettings } from '../save';

const SWITCHES: [keyof GameSettings, string][] = [
  ['sound', '소리'],
  ['calm', '움직임 줄이기'],
  ['preview', '발자국 미리보기'],
];
const STEPS: [title: string, yes: string][] = [
  ['처음부터 할까요?', '지울래요'],
  ['씨앗과 모자까지 모두 사라져요', '정말 지우기'],
];

export function settingsScreen(nav: Nav): Screen {
  const el = h('main', {});
  /** 0 = 닫힘, 1·2 = 확인 단계 */
  let step = 0;

  function draw(focus?: string): void {
    const data = getSave();
    const rows = SWITCHES.map(([key, label]) => {
      const on = data.settings[key];
      const b = button('setting', key, () => {
        setSettings({ [key]: !on });
        draw(key);
      }, h('i', { class: `ic ic-${key}` }), h('span', {}, label), h('i', { class: 'switch' }));
      b.setAttribute('role', 'switch');
      b.setAttribute('aria-checked', String(on));
      return b;
    });
    const reset = button('setting danger', 'reset', () => {
      step = 1;
      draw('cancel');
    }, h('i', { class: 'ic ic-reset' }), h('span', {}, '처음부터'));

    const list = h('div', { class: 'settings panel' }, ...rows, reset);
    el.replaceChildren(header(nav, '설정'), list);
    if (step > 0) {
      const [title, yes] = STEPS[step - 1]!;
      list.inert = true;
      el.querySelector('header')!.inert = true;
      el.append(
        h(
          'div',
          { class: 'veil' },
          h(
            'div',
            { class: 'card', role: 'alertdialog', 'aria-label': title },
            h('h2', {}, title),
            h('div', { class: 'pips' }, ...STEPS.map((_, i) => h('i', { class: `pip ${i < step ? 'on' : ''}` }))),
            h(
              'div',
              { class: 'row' },
              button('btn primary', 'cancel', close, '그만두기'),
              button('btn danger', `yes-${step}`, () => {
                if (step < STEPS.length) {
                  step++;
                  draw('cancel');
                } else {
                  resetSave();
                  close();
                }
              }, yes),
            ),
          ),
        ),
      );
    }
    paintRoom(el, data.look.room);
    el.classList.remove(...['den', 'night', 'garden', 'kitchen'].filter((r) => r !== data.look.room).map((r) => `room-${r}`));
    if (focus) el.querySelector<HTMLElement>(`[data-k="${focus}"]`)?.focus();
  }
  function close(): void {
    step = 0;
    draw('reset');
  }

  draw();
  return {
    el,
    focus: () => el.querySelector<HTMLElement>('.setting'),
    escape() {
      if (step === 0) return false;
      close();
      return true;
    },
  };
}
