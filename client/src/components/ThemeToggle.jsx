import { useState } from 'react';
import Icon from './Icon.jsx';
import { getTheme, saveTheme } from '../utils/theme.js';

export default function ThemeToggle({ className = '' }) {
  const [theme, setTheme] = useState(getTheme);
  const toggle = () => { const n = theme === 'dark' ? 'light' : 'dark'; saveTheme(n); setTheme(n); };
  return (
    <button type="button" className={'theme-btn ' + className} onClick={toggle}
      title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
      aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}>
      <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={19} />
    </button>
  );
}
