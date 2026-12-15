import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, getStoredToken, setStoredToken } from '../lib/api';
import { Tenant, User } from '../types';

interface AuthContextValue {
  user: User | null;
  tenant: Tenant | null;
  token: string | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: {
    companyName: string;
    evolutionInstanceName?: string;
    name: string;
    email: string;
    password: string;
  }) => Promise<void>;
  logout: () => void;
  updateTenant: (tenant: Tenant) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [token, setToken] = useState<string | null>(() => getStoredToken());
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    let active = true;

    async function hydrate() {
      const saved = getStoredToken();
      if (!saved) {
        setLoading(false);
        return;
      }

      try {
        const res = await api.me();
        if (!active) return;
        setUser(res.user);
        setTenant(res.tenant);
        setToken(saved);
      } catch {
        if (!active) return;
        setStoredToken(null);
        setToken(null);
        setUser(null);
        setTenant(null);
      } finally {
        if (active) setLoading(false);
      }
    }

    hydrate();
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const res = await api.login(email, password);
    setStoredToken(res.token);
    setToken(res.token);
    setUser(res.user);
    setTenant(res.tenant);
  }, []);

  const register = useCallback(
    async (payload: {
      companyName: string;
      evolutionInstanceName?: string;
      name: string;
      email: string;
      password: string;
    }) => {
      const res = await api.register(payload);
      setStoredToken(res.token);
      setToken(res.token);
      setUser(res.user);
      setTenant(res.tenant);
    },
    []
  );

  const logout = useCallback(() => {
    setStoredToken(null);
    setToken(null);
    setUser(null);
    setTenant(null);
  }, []);

  const updateTenant = useCallback((nextTenant: Tenant) => {
    setTenant(nextTenant);
  }, []);

  return (
    <AuthContext.Provider value={{ user, tenant, token, loading, login, register, logout, updateTenant }}>
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth deve ser utilizado dentro de AuthProvider');
  }
  return ctx;
}
