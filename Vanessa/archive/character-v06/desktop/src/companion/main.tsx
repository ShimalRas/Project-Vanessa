import React from 'react';
import ReactDOM from 'react-dom/client';
import { CompanionWindow } from './CompanionWindow';
import './companion.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <CompanionWindow />
  </React.StrictMode>,
);
