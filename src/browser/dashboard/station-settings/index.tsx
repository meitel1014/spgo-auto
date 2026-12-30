import '@fontsource/noto-sans-jp/400.css';
import '@fontsource/noto-sans-jp/700.css';
import '@fontsource/noto-sans-jp/900.css';
import '@/browser/global.css';
import '../dashboard.css';
import './style.css';
import { createRoot } from 'react-dom/client';
import { ConnectionGuard } from '../ConnectionGuard';
import { App } from './App';

createRoot(document.getElementById('root')!).render(
  <ConnectionGuard>
    <App />
  </ConnectionGuard>,
);
