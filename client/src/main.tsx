import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { initPwaListeners, registerServiceWorker } from './services/pwa';
import './index.css';

initPwaListeners();
void registerServiceWorker();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
