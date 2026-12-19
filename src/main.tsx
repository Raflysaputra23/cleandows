import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/space-grotesk/latin-400.css';
import '@fontsource/space-grotesk/latin-500.css';
import '@fontsource/space-grotesk/latin-600.css';
import '@fontsource/space-grotesk/latin-700.css';
import '@fontsource/poppins/latin-400.css';
import '@fontsource/poppins/latin-500.css';
import '@fontsource/poppins/latin-600.css';
import '@fontsource/poppins/latin-700.css';
import App from './App';
import { BatasErrorAplikasi } from './components/BatasErrorAplikasi';
import './index.css';

const elemenRoot = document.getElementById('root');
if (elemenRoot) {
  createRoot(elemenRoot).render(
    <StrictMode>
      <BatasErrorAplikasi>
        <App />
      </BatasErrorAplikasi>
    </StrictMode>,
  );
}
