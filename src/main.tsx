import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

const elemenRoot = document.getElementById('root');
if (elemenRoot) {
  createRoot(elemenRoot).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
