import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export type ThemeChoice = 'light' | 'dark' | 'system';
export type Theme = 'light' | 'dark';
const KEY = 'research:theme';

interface Ctx { choice: ThemeChoice; theme: Theme; setChoice(choice: ThemeChoice): void }
const ThemeContext = createContext<Ctx>({ choice: 'system', theme: 'light', setChoice: () => undefined });
export const useTheme = () => useContext(ThemeContext);

const media = () => window.matchMedia('(prefers-color-scheme: dark)');
function readChoice(): ThemeChoice {
  const saved = localStorage.getItem(KEY);
  return saved === 'light' || saved === 'dark' ? saved : 'system';
}

/** Light, dark or follow the system. The choice is saved; index.html applies it before first paint so nothing flashes. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [choice, setChoiceState] = useState<ThemeChoice>(readChoice);
  const [systemDark, setSystemDark] = useState(() => media().matches);
  useEffect(() => {
    const m = media();
    const onChange = () => setSystemDark(m.matches);
    m.addEventListener('change', onChange);
    return () => m.removeEventListener('change', onChange);
  }, []);
  const theme: Theme = choice === 'system' ? (systemDark ? 'dark' : 'light') : choice;
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#080808' : '#f5f5f7');
  }, [theme]);
  function setChoice(next: ThemeChoice) {
    if (next === 'system') localStorage.removeItem(KEY); else localStorage.setItem(KEY, next);
    setChoiceState(next);
  }
  return <ThemeContext.Provider value={{ choice, theme, setChoice }}>{children}</ThemeContext.Provider>;
}

/** Concrete colours for libraries that draw SVG attributes and cannot read CSS variables. */
export function chartColors(theme: Theme) {
  return theme === 'dark'
    ? { ink: '#ffffff', soft: '#a1a1aa', muted: '#52525b', grid: 'rgba(255,255,255,0.08)', fill: 'rgba(255,255,255,0.14)' }
    : { ink: '#1d1d1f', soft: '#6e6e73', muted: '#c7c7cc', grid: 'rgba(0,0,0,0.06)', fill: 'rgba(29,29,31,0.10)' };
}
