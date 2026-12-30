import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import {App, Updating} from './App.tsx';
import {keepUpToDate} from './update.ts';
import './tokens.css';
import './style.css';

/* Whether scrollbars take room from what scrolls, as on a PC, or lie over it, as on a phone. No rule in a style sheet can ask. */
const probe = document.body.appendChild(document.createElement('div'));
Object.assign(probe.style, {position: 'absolute', width: '99px', overflow: 'scroll'});
document.documentElement.classList.toggle('scrollbars', probe.offsetWidth > probe.clientWidth);
probe.remove();

const root = document.getElementById('root');
if (!root) throw new Error('Missing root element');
const screen = createRoot(root);
await keepUpToDate(() => screen.render(<StrictMode><Updating/></StrictMode>));
screen.render(<StrictMode><App/></StrictMode>);
