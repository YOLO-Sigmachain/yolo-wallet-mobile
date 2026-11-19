import './setupShim';

import ReactDOM from 'react-dom/client';

import * as wasm from '@minotaur-ergo/ergo-lib';
import 'reflect-metadata';

import AppTheme from './components/app-theme/AppTheme';
import MinotaurApp from './components/app/MinotaurApp';
import './index.css';

// Upstream printed a tip request with the Minotaur team's Ergo address here.
// Removed in the YOLO fork.
console.log(wasm);

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <AppTheme>
    <MinotaurApp />
  </AppTheme>,
);
