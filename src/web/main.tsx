import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { localServer } from './backend.ts';
import { Editor } from './editor.ts';
import { Player } from './player.ts';
import './styles.css';

const root = document.getElementById('root');
if (root) createRoot(root).render(<App editor={new Editor(localServer)} player={new Player()} />);
