import { createRoot } from 'react-dom/client';
import 'lenis/dist/lenis.css';
import './styles/app.css';
import './styles/animated-list.css';
import './styles/rubber-segment.css';
import App from './App';

createRoot(document.getElementById('root')!).render(<App />);
