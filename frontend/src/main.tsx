import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { Shell } from './components/Shell';
import { EvaluatePage } from './pages/EvaluatePage';
import { PlaygroundPage } from './pages/PlaygroundPage';
import { ResearchPage } from './pages/ResearchPage';
import { RunPage } from './pages/RunPage';
import { ErrorBoundary } from './components/ErrorBoundary';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
    <BrowserRouter>
      <Routes>
        <Route element={<Shell />}>
          <Route index element={<ResearchPage />} />
          <Route path="runs/:id" element={<RunPage />} />
          <Route path="playground" element={<PlaygroundPage />} />
          <Route path="evaluate" element={<EvaluatePage />} />
          <Route path="*" element={<ResearchPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
    </ErrorBoundary>
  </StrictMode>,
);
