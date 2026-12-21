import { MotionConfig } from 'motion/react';
import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { Shell } from './components/Shell';
import { PlaygroundPage } from './pages/PlaygroundPage';
import { ResearchPage } from './pages/ResearchPage';
import { RunPage } from './pages/RunPage';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ThemeProvider } from './lib/theme';
import { LoadingPage } from './components/ui';
import './styles.css';

// The charts library is only needed on Evaluate, so it loads with that page.
const EvaluatePage = lazy(() => import('./pages/EvaluatePage').then(m => ({ default: m.EvaluatePage })));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
    <ThemeProvider>
    <MotionConfig reducedMotion="user">
    <BrowserRouter>
      <Routes>
        <Route element={<Shell />}>
          <Route index element={<ResearchPage />} />
          <Route path="runs/:id" element={<RunPage />} />
          <Route path="playground" element={<PlaygroundPage />} />
          <Route path="evaluate" element={<Suspense fallback={<LoadingPage />}><EvaluatePage /></Suspense>} />
          <Route path="*" element={<ResearchPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
    </MotionConfig>
    </ThemeProvider>
    </ErrorBoundary>
  </StrictMode>,
);
