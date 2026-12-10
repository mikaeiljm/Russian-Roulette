import { createContext, useContext, useEffect, useMemo, useState, type PropsWithChildren } from 'react';
import { pb } from '../lib/pocketbase';
import { login, logout, register, restoreSession, type AppUser, type RegistrationInput } from './authService';

type AuthContextValue = {
  user: AppUser | null;
  ready: boolean;
  login: (email: string, password: string) => Promise<AppUser>;
  register: (input: RegistrationInput) => Promise<AppUser>;
  logout: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const [user, setUser] = useState<AppUser | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    const unsubscribe = pb.authStore.onChange((token, record) => {
      if (active) setUser(token && record ? record as AppUser : null);
    }, true);

    const restore = async () => {
      await restoreSession();
      if (active) setReady(true);
    };
    void restore();

    const refreshOnReturn = () => {
      if (document.visibilityState === 'visible' && pb.authStore.token) {
        void restoreSession();
      }
    };
    document.addEventListener('visibilitychange', refreshOnReturn);

    return () => {
      active = false;
      unsubscribe();
      document.removeEventListener('visibilitychange', refreshOnReturn);
    };
  }, []);

  const value = useMemo<AuthContextValue>(() => ({
    user,
    ready,
    login,
    register,
    logout,
  }), [user, ready]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}

