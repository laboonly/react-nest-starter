import { createBrowserRouter } from 'react-router-dom';
import App from './App';
import HomePage from './pages/HomePage';
import NotFoundPage from './pages/NotFoundPage';
import ApplicationsPage from './pages/ApplicationsPage';
import ResumePage from './pages/ResumePage';

export const router = createBrowserRouter([
  {
    path: '/',
    element: <App />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'chat', lazy: async () => ({ Component: (await import('./pages/ChatPage')).default }) },
      { path: 'applications', element: <ApplicationsPage /> },
      { path: 'resume', element: <ResumePage /> },
      {
        path: 'knowledge',
        lazy: async () => ({ Component: (await import('./pages/KnowledgePage')).default }),
      },
      {
        path: 'project',
        lazy: async () => ({ Component: (await import('./pages/ProjectPage')).default }),
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);
