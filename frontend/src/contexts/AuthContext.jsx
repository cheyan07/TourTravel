import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { userService, authService } from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const checkAuth = useCallback(async () => {
    try {
      const res = await userService.getMe();
      const userData = res?.data?.data || res?.data?.user || res?.data || null;
      setUser(userData);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  useEffect(() => {
    const handleUnauth = () => {
      setUser(null);
    };
    window.addEventListener('auth:unauthorized', handleUnauth);
    return () => window.removeEventListener('auth:unauthorized', handleUnauth);
  }, []);

  const login = async (email, password) => {
    const res = await authService.login(email, password);
    const userData = res?.data?.user || res?.data?.data || res?.data || null;
    setUser(userData);
    return res;
  };

  const signup = async (name, email, password, passwordConfirm) => {
    const res = await authService.signup(name, email, password, passwordConfirm);
    const userData = res?.data?.user || res?.data?.data || res?.data || null;
    setUser(userData);
    return res;
  };

  const requestOtp = async (name, email) => {
    return await authService.requestOtp(name, email);
  };

  const completeSignup = async (email, otp, name, password, passwordConfirm) => {
    const res = await authService.completeSignup(email, otp, name, password, passwordConfirm);
    const userData = res?.data?.user || res?.data?.data || res?.data || null;
    setUser(userData);
    return res;
  };

  const resendOtp = async email => {
    return await authService.resendOtp(email);
  };

  const logout = async () => {
    await authService.logout();
    setUser(null);
  };

  const updateUser = updatedUser => {
    setUser(updatedUser);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        signup,
        requestOtp,
        completeSignup,
        resendOtp,
        logout,
        updateUser,
        checkAuth,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
