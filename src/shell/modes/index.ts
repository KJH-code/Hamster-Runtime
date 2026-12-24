/** 오늘의 퍼즐·끝없는 굴을 타이틀에 건다. startShell 보다 먼저 import 해야 한다 */
import { registerMode } from '../modes';
import { dailyMode } from './daily';
import { rogueMode } from './rogue';
import './modes.css';

registerMode('daily', dailyMode);
registerMode('rogue', rogueMode);
