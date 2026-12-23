import NormalPage from './components/tasks/NormalPage';
import CollaborationPage from './components/CollaborationPage';
import DevicePage from './components/auth/DevicePage';

import TimePage from './features/time/TimePage';
import { TimeProvider } from './features/time/TimeProvider';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import Layout from './components/ui/Layout';
import TaskAlarm from './features/reminders/TaskAlarm';
import AuthPage from './components/auth/AuthPage';
import DashboardPage from './components/dashboard/DashboardPage';
import ProjectsPage from './components/projects/ProjectsPage';
import ProjectDetailPage from './components/projects/ProjectDetailPage';
import TasksPage from './components/tasks/TasksPage';

const PrivateRoute = ({ children }) => {
  const { user } = useAuth();
  return user ? children : <Navigate to="/login" replace />;
};

const PublicRoute = ({ children }) => {
  const { user } = useAuth();
  return !user ? children : <Navigate to="/dashboard" replace />;
};

const AppRoutes = () => (
  <Routes>
    <Route path="/login" element={<PublicRoute><AuthPage /></PublicRoute>} />
    <Route path="/" element={<Navigate to="/dashboard" replace />} />
    <Route path="/dashboard" element={<PrivateRoute><Layout><DashboardPage /></Layout></PrivateRoute>} />
    <Route path="/projects" element={<PrivateRoute><Layout><ProjectsPage /></Layout></PrivateRoute>} />
    <Route path="/people" element={<PrivateRoute><Layout><CollaborationPage people /></Layout></PrivateRoute>} />
    <Route path="/requests" element={<PrivateRoute><Layout><CollaborationPage /></Layout></PrivateRoute>} />
    <Route path="/scan" element={<DevicePage />} />
    <Route path="/enroll" element={<DevicePage enroll />} />
    <Route path="/projects/:id" element={<PrivateRoute><Layout><ProjectDetailPage /></Layout></PrivateRoute>} />
    <Route path="/tasks" element={<PrivateRoute><Layout><TasksPage /></Layout></PrivateRoute>} />
    <Route path="/normal" element={<PrivateRoute><Layout><NormalPage /></Layout></PrivateRoute>} />

    <Route path="/time" element={<PrivateRoute><Layout><TimePage /></Layout></PrivateRoute>} />
    <Route path="*" element={<Navigate to="/dashboard" replace />} />
  </Routes>
);

function AccountRoutes() {
  const { user } = useAuth();
  return <TimeProvider key={user?.id ?? "guest"} accountId={user?.id ?? "guest"}><TaskAlarm key={user?.id ?? 'guest'} user={user} /><AppRoutes /></TimeProvider>;
}

function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <AccountRoutes />
          <Toaster
            position="top-right"
            toastOptions={{
              duration: 3000,
              style: {
                fontSize: '14px',
                fontFamily: 'system-ui, sans-serif',
                borderRadius: '12px',
                padding: '12px 16px',
              },
              success: { iconTheme: { primary: '#10b981', secondary: 'white' } },
              error: { iconTheme: { primary: '#ef4444', secondary: 'white' } },
            }}
          />
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
