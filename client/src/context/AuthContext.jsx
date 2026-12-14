import { API_BASE_URL } from "../config/api";
import React, { createContext, useContext, useEffect, useMemo, useState } from "react";

const AuthContext = createContext(null);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within an AuthProvider");
  return context;
};

const clearStoredSession = () => {
  localStorage.removeItem("token");
  localStorage.removeItem("userName");
  localStorage.removeItem("userEmail");
};

const readStoredUser = () => {
  const name = localStorage.getItem("userName");
  const email = localStorage.getItem("userEmail");
  return name && email ? { name, email } : null;
};

const parseResponse = async (response) => {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || `Request failed (${response.status}).`);
  return data;
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(readStoredUser);
  const [token, setToken] = useState(() => localStorage.getItem("token"));
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState("");

  useEffect(() => {
    let active = true;
    const verifySession = async () => {
      if (!token) {
        if (active) { setUser(null); setLoading(false); setAuthError(""); }
        return;
      }
      setLoading(true);
      try {
        const response = await fetch(`${API_BASE_URL}/auth/me`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        const data = await parseResponse(response);
        if (!data.user?.email) throw new Error("The server returned an invalid user profile.");
        if (active) {
          setUser(data.user);
          localStorage.setItem("userName", data.user.name || "");
          localStorage.setItem("userEmail", data.user.email);
          setAuthError("");
        }
      } catch (error) {
        if (!active) return;
        if (/invalid|expired|not found|authentication is required/i.test(error.message)) {
          clearStoredSession();
          setToken(null);
          setUser(null);
        } else {
          setAuthError("We couldn't verify your session because the server is unavailable. Check the backend and retry.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    verifySession();
    return () => { active = false; };
  }, [token]);

  const saveSession = (data) => {
    if (!data?.token || !data?.user?.email) throw new Error("The server returned an incomplete sign-in response.");
    localStorage.setItem("token", data.token);
    localStorage.setItem("userName", data.user.name || "");
    localStorage.setItem("userEmail", data.user.email);
    setUser(data.user);
    setAuthError("");
    setToken(data.token);
  };

  const authenticate = async (endpoint, payload) => {
    try {
      const response = await fetch(`${API_BASE_URL}/auth/${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await parseResponse(response);
      saveSession(data);
      return { success: true, data };
    } catch (error) {
      const message = error instanceof TypeError
        ? "Cannot connect to the server. Start the backend and check VITE_API_BASE_URL."
        : error.message;
      return { success: false, message };
    }
  };

  const login = (email, password) => authenticate("login", {
    email: String(email || "").trim().toLowerCase(), password
  });

  const register = (name, email, password, confirmPassword) => authenticate("register", {
    name: String(name || "").trim(),
    email: String(email || "").trim().toLowerCase(),
    password,
    confirmPassword
  });

  const loginWithSocial = async () => ({
    success: false,
    message: "Social sign-in is not configured. Please use email and password."
  });

  const logout = () => {
    clearStoredSession();
    setToken(null);
    setUser(null);
    setAuthError("");
  };

  const value = useMemo(() => ({
    user, token, loading, authError,
    isAuthenticated: Boolean(token && user),
    login, register, loginWithSocial, logout
  }), [user, token, loading, authError]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
