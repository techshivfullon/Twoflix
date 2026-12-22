import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { ToastProvider } from './contexts/ToastContext';
import { WatchlistProvider } from './contexts/WatchlistContext';
import { RoomGuardProvider } from './contexts/RoomGuardContext';
import { Layout } from './components/Layout';
import { ProtectedRoute } from './components/ProtectedRoute';
import { ToastContainer } from './components/ToastContainer';
import { ScrollToTop } from './components/ScrollToTop';

import { HomePage } from './pages/HomePage';
import { HowItWorksPage } from './pages/HowItWorksPage';
import { LoginPage } from './pages/LoginPage';
import { SignupPage } from './pages/SignupPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { DashboardPage } from './pages/DashboardPage';
import { ProfilePage } from './pages/ProfilePage';
import { WatchRoomPage } from './pages/WatchRoomPage';
import { NotFoundPage } from './pages/NotFoundPage';

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <WatchlistProvider>
            <RoomGuardProvider>
              <ScrollToTop />
              <Routes>
              <Route
                path="/"
                element={
                  <Layout>
                    {({ openCreateRoom, openJoinRoom }) => (
                      <HomePage
                        onCreateRoom={openCreateRoom}
                        onJoinRoom={openJoinRoom}
                      />
                    )}
                  </Layout>
                }
              />
              <Route
                path="/how-it-works"
                element={
                  <Layout>
                    {({ openCreateRoom, openJoinRoom }) => (
                      <HowItWorksPage
                        onCreateRoom={openCreateRoom}
                        onJoinRoom={openJoinRoom}
                      />
                    )}
                  </Layout>
                }
              />
              <Route
                path="/login"
                element={<Layout>{() => <LoginPage />}</Layout>}
              />
              <Route
                path="/signup"
                element={<Layout>{() => <SignupPage />}</Layout>}
              />
              <Route
                path="/forgot-password"
                element={<Layout>{() => <ForgotPasswordPage />}</Layout>}
              />
              <Route
                path="/reset-password"
                element={<Layout>{() => <ResetPasswordPage />}</Layout>}
              />
              <Route
                path="/dashboard"
                element={
                  <Layout>
                    {({ openCreateRoom, openJoinRoom }) => (
                      <ProtectedRoute>
                        <DashboardPage
                          onCreateRoom={openCreateRoom}
                          onJoinRoom={openJoinRoom}
                        />
                      </ProtectedRoute>
                    )}
                  </Layout>
                }
              />
              <Route
                path="/profile"
                element={
                  <Layout>
                    {() => (
                      <ProtectedRoute>
                        <ProfilePage />
                      </ProtectedRoute>
                    )}
                  </Layout>
                }
              />
              <Route
                path="/room/:id"
                element={
                  <Layout hideFooter>
                    {() => (
                      <ProtectedRoute>
                        <WatchRoomPage />
                      </ProtectedRoute>
                    )}
                  </Layout>
                }
              />
              <Route
                path="*"
                element={<Layout>{() => <NotFoundPage />}</Layout>}
              />
            </Routes>
            <ToastContainer />
            </RoomGuardProvider>
          </WatchlistProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}
