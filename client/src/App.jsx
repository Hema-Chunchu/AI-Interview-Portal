import React from "react";
import { BrowserRouter as Router, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import ProtectedRoute from "./components/ProtectedRoute";
import LoginPage from "./pages/LoginPage";
import InterviewSelectionPage from "./pages/InterviewSelectionPage";
import InterviewPage from "./pages/InterviewPage";
import ReportPage from "./pages/ReportPage";
import ProfilePage from "./pages/ProfilePage";
import HistoryPage from "./pages/HistoryPage";
import SettingsPage from "./pages/SettingsPage";

const PublicRoute = ({ children }) => {
  const { isAuthenticated, loading } = useAuth();
  if (loading) return <div className="loading-wrapper" role="status"><div className="spinner" /></div>;
  return isAuthenticated ? <Navigate to="/profile" replace /> : children;
};

const RootRedirect = () => {
  const { isAuthenticated, loading } = useAuth();
  if (loading) return <div className="loading-wrapper" role="status"><div className="spinner" /></div>;
  return <Navigate to={isAuthenticated ? "/profile" : "/login"} replace />;
};

const NotFound = () => (
  <main className="loading-wrapper">
    <h1>Page not found</h1>
    <p>The page you requested does not exist.</p>
    <a href="/">Return to home</a>
  </main>
);

function App() {
  return (
    <AuthProvider>
      <Router>
        <Routes>
          <Route path="/login" element={<PublicRoute><LoginPage /></PublicRoute>} />
          <Route path="/interviews" element={<ProtectedRoute><InterviewSelectionPage /></ProtectedRoute>} />
          <Route path="/interview/:id" element={<ProtectedRoute><InterviewPage /></ProtectedRoute>} />
          <Route path="/report/:id" element={<ProtectedRoute><ReportPage /></ProtectedRoute>} />
          <Route path="/profile" element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />
          <Route path="/history" element={<ProtectedRoute><HistoryPage /></ProtectedRoute>} />
          <Route path="/settings" element={<ProtectedRoute><SettingsPage /></ProtectedRoute>} />
          <Route path="/" element={<RootRedirect />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Router>
    </AuthProvider>
  );
}

export default App;
