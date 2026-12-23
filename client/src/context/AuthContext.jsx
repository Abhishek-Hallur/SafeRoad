import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  linkWithCredential,
  onAuthStateChanged,
  signInWithCustomToken,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut
} from 'firebase/auth';
import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, registerUnauthorizedHandler, setAccessToken } from '../api/client.js';
import { firebaseAuth, getFirebaseAuthMessage, requireFirebaseAuth } from '../firebase.js';

const AuthContext = createContext(null);
const firebaseSessionRequests = new Map();
let pendingGoogleCredential = null;

function usesLegacyAccount(error) {
  return ['auth/invalid-credential', 'auth/user-not-found', 'auth/wrong-password'].includes(error?.code);
}

async function getSafeRoadSession(firebaseUser) {
  const existing = firebaseSessionRequests.get(firebaseUser.uid);
  if (existing) return existing;

  const request = (async () => {
    const idToken = await firebaseUser.getIdToken();
    const initialList = /^\/(routes|buses)\/?$/.exec(window.location.pathname)?.[1];
    const res = await api.post('/auth/firebase/session', { initialList }, {
      headers: { Authorization: `Bearer ${idToken}` }
    });
    return res.data.data;
  })().finally(() => firebaseSessionRequests.delete(firebaseUser.uid));

  firebaseSessionRequests.set(firebaseUser.uid, request);
  return request;
}

const LAST_PORTAL_KEY = 'saferoad-last-portal';

function readLastPortal() {
  try {
    return sessionStorage.getItem(LAST_PORTAL_KEY) === 'driver' ? 'driver' : 'parent';
  } catch {
    return 'parent';
  }
}

function writeLastPortal(role) {
  const portal = role === 'driver' ? 'driver' : 'parent';
  try {
    sessionStorage.setItem(LAST_PORTAL_KEY, portal);
  } catch {
    // Ignore storage errors in restricted browsing modes.
  }
  return portal;
}

export function AuthProvider({ children }) {
  const queryClient = useQueryClient();
  const creatingIdentity = useRef(false);
  const [user, setUser] = useState(null);
  const [lastPortal, setLastPortal] = useState(readLastPortal);
  const [isInitializing, setIsInitializing] = useState(true);

  const applyUser = useCallback((nextUser) => {
    if (nextUser) setLastPortal(writeLastPortal(nextUser.role));
    setUser(nextUser);
  }, []);

  const clearSession = useCallback(() => {
    setAccessToken(null);
    setUser(null);
    queryClient.clear();
    pendingGoogleCredential = null;
  }, [queryClient]);

  const syncFirebaseUser = useCallback(async (firebaseUser) => {
    const session = await getSafeRoadSession(firebaseUser);
    if (firebaseAuth?.currentUser?.uid !== firebaseUser.uid) throw new Error('Please sign in again.');
    setAccessToken(session.accessToken);
    const list = session.initialList;
    if (list && ['routes', 'buses'].includes(list.name) && list.meta?.limit === 8 && list.meta.page === 1) {
      queryClient.setQueryData([list.name, 1, '', ''], { data: list.data, meta: list.meta });
    }
    applyUser(session.user);
    return session.user;
  }, [applyUser, queryClient]);

  useEffect(() => {
    registerUnauthorizedHandler(clearSession);
  }, [clearSession]);

  useEffect(() => {
    if (!firebaseAuth) {
      clearSession();
      setIsInitializing(false);
      return undefined;
    }

    let active = true;
    const unsubscribe = onAuthStateChanged(firebaseAuth, async (firebaseUser) => {
      if (!firebaseUser) {
        if (active) clearSession();
        if (active) setIsInitializing(false);
        return;
      }

      // Password sign-up creates a Firebase identity before the school request exists.
      if (creatingIdentity.current) return;
      try {
        await syncFirebaseUser(firebaseUser);
      } catch (error) {
        if (active && firebaseAuth.currentUser?.uid === firebaseUser.uid) {
          clearSession();
          if (error?.response?.data?.error?.code === 'SIGN_IN_AGAIN') await signOut(firebaseAuth);
        }
      } finally {
        if (active) setIsInitializing(false);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [clearSession, syncFirebaseUser]);

  const login = useCallback(async ({ email, password }) => {
    const auth = requireFirebaseAuth();
    try {
      const credential = await signInWithEmailAndPassword(auth, email, password);
      if (pendingGoogleCredential) {
        await linkWithCredential(credential.user, pendingGoogleCredential);
        pendingGoogleCredential = null;
      }
      return await syncFirebaseUser(credential.user);
    } catch (firebaseError) {
      if (!usesLegacyAccount(firebaseError)) throw firebaseError;

      try {
        const migration = await api.post('/auth/firebase/migrate', { email, password });
        const credential = await signInWithCustomToken(auth, migration.data.data.customToken);
        if (pendingGoogleCredential) {
          await linkWithCredential(credential.user, pendingGoogleCredential);
          pendingGoogleCredential = null;
        }
        return await syncFirebaseUser(credential.user);
      } catch (migrationError) {
        if (migrationError?.response?.status === 401 || migrationError?.response?.status === 404) {
          throw firebaseError;
        }
        throw migrationError;
      }
    }
  }, [syncFirebaseUser]);

  const beginGoogleSignIn = useCallback(async () => {
    const auth = requireFirebaseAuth();
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    return (await signInWithPopup(auth, provider)).user;
  }, []);

  const loginWithGoogle = useCallback(async () => {
    try {
      const firebaseUser = await beginGoogleSignIn();
      return await syncFirebaseUser(firebaseUser);
    } catch (error) {
      if (error?.code === 'auth/account-exists-with-different-credential') {
        pendingGoogleCredential = GoogleAuthProvider.credentialFromError(error);
      }
      throw error;
    }
  }, [beginGoogleSignIn, syncFirebaseUser]);

  const register = useCallback(async ({ password, ...profile }) => {
    const auth = requireFirebaseAuth();
    let identity = auth.currentUser;
    if (password) {
      creatingIdentity.current = true;
      try {
        identity = (await createUserWithEmailAndPassword(auth, profile.email, password)).user;
      } finally {
        creatingIdentity.current = false;
      }
    }
    if (!identity || identity.email?.toLowerCase() !== profile.email.toLowerCase()) {
      throw new Error('Please sign in with this email first.');
    }
    const idToken = await identity.getIdToken();
    const res = await api.post('/auth/register', profile, {
      headers: { Authorization: `Bearer ${idToken}` }
    });
    setAccessToken(res.data.data.accessToken);
    applyUser(res.data.data.user);
    return res.data.data.user;
  }, [applyUser]);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout').catch(() => {});
    } finally {
      if (firebaseAuth) await signOut(firebaseAuth).catch(() => {});
      clearSession();
    }
  }, [clearSession]);

  const refreshProfile = useCallback(async () => {
    const res = await api.get('/auth/me');
    applyUser(res.data.data.user);
    return res.data.data.user;
  }, [applyUser]);

  const value = useMemo(
    () => ({
      user,
      lastPortal,
      isAuthenticated: Boolean(user),
      isInitializing,
      login,
      loginWithGoogle,
      beginGoogleSignIn,
      register,
      logout,
      refreshProfile,
      getAuthErrorMessage: getFirebaseAuthMessage
    }),
    [user, lastPortal, isInitializing, login, loginWithGoogle, beginGoogleSignIn, register, logout, refreshProfile]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
