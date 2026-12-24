import './shell/style.css';
import { startShell } from './shell/index';
import './shell/modes/index';

startShell(document.getElementById('app')!);
