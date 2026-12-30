import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {ErrorBoundary, clearKiroVTCacheAndReload} from './components/ErrorBoundary.tsx';
import './index.css';

declare global {
  interface Window {
    __kirovtBooted?: boolean;
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    void clearKiroVTCacheAndReload(false);
  });
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  );
  window.__kirovtBooted = true;
}
