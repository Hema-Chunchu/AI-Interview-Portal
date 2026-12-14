import React from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

const ProtectedRoute = ({ children }) => {
  const { isAuthenticated, loading, authError } = useAuth();
  const location = useLocation();

  if (loading) {
    return <div className="loading-wrapper" role="status" aria-live="polite">
      <div className="spinner" />
      <p>Verifying your session...</p>
    </div>;
  }

  if (authError) {
    return <main className="loading-wrapper" role="alert">
      <p>{authError}</p>
      <button className="btn-primary" onClick={() => window.location.reload()}>Retry</button>
    </main>;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return children;
};

export default ProtectedRoute;
