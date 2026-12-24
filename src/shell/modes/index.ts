/** 오늘의 퍼즐을 타이틀에 건다. startShell 보다 먼저 import 해야 한다 */
import { registerMode } from '../modes';
import { dailyMode } from './daily';
import './modes.css';

registerMode('daily', dailyMode);
