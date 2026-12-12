import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import './index.css';
import { getTheme, applyTheme } from './utils/theme.js';
applyTheme(getTheme());

ReactDOM.createRoot(document.getElementById('root')).render(<App />);
