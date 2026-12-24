/** 오늘의 퍼즐·끝없는 굴·레벨 만들기를 타이틀에 건다. startShell 보다 먼저 import 해야 한다 */
import { registerMode } from '../modes';
import { dailyMode } from './daily';
import { makerMode } from './maker';
import { rogueMode } from './rogue';
import './modes.css';

registerMode('daily', dailyMode);
registerMode('rogue', rogueMode);
registerMode('editor', makerMode);

// 열어 둔 탭에 링크를 붙여 넣은 경우
window.addEventListener('hashchange', () => {
  if (location.hash.startsWith('#m=')) location.reload();
});
