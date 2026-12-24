import type { HatId, Room, Skin } from '../../art/names';
import { SHOP, shopItem, type ShopItem, type ShopKind } from '../../data/shop';
import type { Look } from '../../game/contract';
import { blockPic, ham, hatIcon, paintRoom, seedPic } from '../art';
import { header, seedChip } from '../common';
import { button, h } from '../dom';
import type { Nav, Screen } from '../nav';
import { buy, getSave, owns, setLook, wallet } from '../save';

const TABS: [ShopKind, string][] = [
  ['hat', '모자'],
  ['skin', '블록'],
  ['room', '방'],
];

function wearing(look: Look, item: ShopItem): boolean {
  return look[item.kind] === item.id;
}
function tried(look: Look, item: ShopItem): Look {
  return { ...look, [item.kind]: item.id as HatId & Skin & Room };
}

export function wardrobeScreen(nav: Nav): Screen {
  let tab: ShopKind = 'hat';
  /** 입어 보는 중인 (아직 안 산) 물건 */
  let trying: ShopItem | null = null;
  const el = h('main', {});

  function choose(key: string): void {
    const data = getSave();
    const item = key === 'hat:none' ? null : shopItem(key)!;
    if (!item) {
      trying = null;
      setLook({ hat: null });
    } else if (owns(data, item.key)) {
      trying = null;
      setLook(tried(data.look, item));
    } else if (trying?.key === item.key) {
      el.querySelector<HTMLElement>('[data-k="buy"]')?.focus();
      return;
    } else {
      trying = item;
    }
    draw(key);
  }

  function draw(focus?: string): void {
    const data = getSave();
    const money = wallet(data);
    const look = trying ? tried(data.look, trying) : data.look;

    const stage = h(
      'section',
      { class: 'stage' },
      ham('normal', 0, look.hat, 'dressed'),
      blockPic(look.skin, 'sample'),
    );
    paintRoom(stage, look.room);
    if (trying) {
      const item = trying;
      const short = item.price - money;
      const b = button('btn primary buy', 'buy', () => {
        if (!buy(item.key)) return;
        setLook(tried(getSave().look, item));
        trying = null;
        draw(item.key);
      }, h('b', {}, '사기'), seedPic(true), h('b', {}, String(item.price)));
      if (short > 0) {
        b.setAttribute('aria-disabled', 'true');
        b.setAttribute('aria-label', `씨앗 ${short}개 모자라요`);
      }
      stage.append(h('div', { class: 'offer' }, h('span', { class: 'what' }, short > 0 ? `${short}개 더 모으면` : item.name), b));
    }

    const tabs = h(
      'div',
      { class: 'tabs', role: 'tablist' },
      ...TABS.map(([kind, label]) => {
        const b = button(`tab ${kind === tab ? 'on' : ''}`, `tab-${kind}`, () => {
          tab = kind;
          trying = null;
          draw(`tab-${kind}`);
        }, label);
        b.setAttribute('role', 'tab');
        b.setAttribute('aria-selected', String(kind === tab));
        return b;
      }),
    );

    const cell = (key: string, name: string, pic: Node, price: number, have: boolean, on: boolean) => {
      const b = button(
        `item ${on ? 'worn' : ''} ${trying?.key === key ? 'trying' : ''} ${have ? '' : 'unowned'}`,
        key,
        () => choose(key),
        pic,
        h('span', { class: 'name' }, name),
        have ? null : h('span', { class: 'price' }, seedPic(true), String(price)),
      );
      b.setAttribute('aria-pressed', String(on));
      return b;
    };
    const grid = h(
      'div',
      { class: 'grid' },
      tab === 'hat' ? cell('hat:none', '맨머리', h('i', { class: 'none' }), 0, true, data.look.hat === null) : null,
      ...SHOP.filter((i) => i.kind === tab).map((i) => {
        let pic: HTMLElement;
        if (i.kind === 'hat') pic = hatIcon(i.id as HatId);
        else if (i.kind === 'skin') pic = blockPic(i.id as Skin, 'block-icon');
        else {
          pic = h('i', { class: 'room-icon' });
          paintRoom(pic, i.id as Room);
        }
        return cell(i.key, i.name, pic, i.price, owns(data, i.key), wearing(data.look, i));
      }),
    );

    el.replaceChildren(header(nav, '옷장', seedChip(money)), h('div', { class: 'wardrobe' }, stage, h('section', { class: 'panel' }, tabs, grid)));
    paintRoom(el, data.look.room);
    el.classList.remove(...['den', 'night', 'garden', 'kitchen'].filter((r) => r !== data.look.room).map((r) => `room-${r}`));
    if (focus) (el.querySelector<HTMLElement>(`[data-k="${focus}"]`))?.focus();
  }

  draw();
  return { el, focus: () => el.querySelector<HTMLElement>('.item.worn') ?? el.querySelector<HTMLElement>('.item') };
}
