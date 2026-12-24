/**
 * 개발용: ?level=이름 으로 판 하나만 연다. 빌드에는 들어가지 않는다.
 * 이름 = 이 폴더의 json, 시험용 level2, 또는 src/data/levels2 의 파일 이름.
 * ?wallet=30 지갑, ?eaten=0,2 먹은 씨앗, ?calm, ?mute, ?room=night, ?skin=ice, ?hat=cap
 */
import '../../shell/style.css';
import type { HatId, Room, Skin } from '../../art/names';
import { parseLevel } from '../../core/level';
import type { ClearReport } from '../contract';
import { mountGame } from '../index';

const files = import.meta.glob<unknown>(['./*.json', '../../data/levels2/*.json', '../../../tests/fixtures/level2.json'], { import: 'default' });
const q = new URLSearchParams(location.search);
const name = q.get('level') ?? 'first';
const load = Object.entries(files).find(([k]) => k.endsWith(`/${name}.json`))?.[1];
const root = document.getElementById('app')!;

declare global {
  interface Window {
    dev: { game: ReturnType<typeof mountGame>; reports: ClearReport[]; log: string[]; open: () => void };
  }
}
if (!load) root.textContent = `판이 없다: ${name} (${Object.keys(files).join(', ')})`;
else {
  const level = parseLevel(await load());
  const log: string[] = [];
  const reports: ClearReport[] = [];
  const open = () => {
    window.dev.game = mountGame(root, level, {
      subtitle: '개발용 판',
      look: { hat: q.get('hat') as HatId | null, skin: (q.get('skin') ?? 'wood') as Skin, room: (q.get('room') ?? 'den') as Room },
      settings: { sound: !q.has('mute'), calm: q.has('calm'), preview: true },
      eaten: (q.get('eaten') ?? '').split(',').filter(Boolean).map(Number),
      next: () => log.push('next'),
      exit: () => log.push('exit'),
      cleared: (r) => reports.push(r),
      settingsChanged: (s) => log.push(`settings ${JSON.stringify(s)}`),
      wallet: q.has('wallet') ? { money: Number(q.get('wallet')), prices: (id) => id.length % 4 + 2 } : undefined,
    });
  };
  window.dev = { game: null as never, reports, log, open };
  open();
}
