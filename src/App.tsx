import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import { auth, authPersistenceReady, googleProvider } from './firebase';
import { createUserProfile, fetchUserProfile } from './services/firestoreService';
import type { UserProfile } from './types/workspace';
import {
  loadCachedProfile,
  saveCachedProfile,
  saveRememberedAccount,
} from './utils/persistence';
import { LoginScreen } from './components/LoginScreen';
import { ToastBanner, type ToastItem, type ToastTone } from './components/ToastBanner';

const OnboardingProfileScreen = lazy(() =>
  import('./components/OnboardingProfileScreen').then((m) => ({
    default: m.OnboardingProfileScreen,
  }))
);
const AuthenticatedWorkspace = lazy(() =>
  import('./components/AuthenticatedWorkspace').then((m) => ({
    default: m.AuthenticatedWorkspace,
  }))
);

function ScreenSpinner() {
  return (
    <div className="min-h-screen bg-[#F6F8FB] flex items-center justify-center p-6">
      <div className="w-6 h-6 rounded-full border-2 border-[#0B5CFF] border-t-transparent animate-spin" />
    </div>
  );
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback((tone: ToastTone, message: string) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, tone, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const formatAppError = useCallback((err: unknown, fallback: string): string => {
    if (err instanceof Error) {
      try {
        const parsed = JSON.parse(err.message) as { error?: string };
        if (parsed?.error) return parsed.error;
      } catch {
        // Non-JSON message
      }
      return err.message || fallback;
    }
    return fallback;
  }, []);

  const updateProfileWithCache = useCallback(
    (updater: UserProfile | null | ((prev: UserProfile | null) => UserProfile | null)) => {
      setProfile((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        if (next) {
          saveCachedProfile(next.uid, next);
          saveRememberedAccount(next);
        }
        return next;
      });
    },
    []
  );

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      pushToast('success', 'Back online.');
    };
    const onOffline = () => {
      setIsOnline(false);
      pushToast('error', 'Network connection lost. Local data stays preserved.');
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [pushToast]);

  const formatAuthError = useCallback((err: unknown, providerLabel: string): string => {
    const code = (err as { code?: string })?.code || '';
    const message = err instanceof Error ? err.message : '';
    if (code === 'auth/unauthorized-domain') {
      const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
      return `Add "${host}" under Firebase Console → Authentication → Settings → Authorized domains to sign in on this GitHub Pages URL.`;
    }
    if (code === 'auth/operation-not-allowed') {
      return `${providerLabel} sign-in is not enabled in Firebase Authentication yet. Enable it under Authentication → Sign-in method.`;
    }
    if (code === 'auth/account-exists-with-different-credential') {
      return 'An account with this email already exists using a different sign-in provider.';
    }
    if (code === 'auth/popup-closed-by-user' || message.includes('popup')) {
      return 'Sign-in popup was closed or blocked. Allow popups and try again.';
    }
    return message || `${providerLabel} sign-in could not be completed.`;
  }, []);

  useEffect(() => {
    let disposed = false;
    let unsubscribe: (() => void) | undefined;

    void authPersistenceReady.then(async () => {
      if (disposed) return;
      try {
        await getRedirectResult(auth);
      } catch (err) {
        if (!disposed) {
          setAuthError(formatAuthError(err, 'Google'));
        }
      }
      if (disposed) return;
      unsubscribe = onAuthStateChanged(auth, async (user) => {
        if (user) {
          setFirebaseUser(user);
          const cached = loadCachedProfile(user.uid);
          if (cached) {
            setProfile(cached);
            setProfileLoading(false);
            setAuthReady(true);
          } else {
            setProfileLoading(true);
          }

          try {
            const loadedProfile = await fetchUserProfile(user.uid);
            if (loadedProfile) {
              updateProfileWithCache(loadedProfile);
            } else if (!cached) {
              setProfile(null);
            }
          } catch (err) {
            if (!cached) {
              setAuthError(formatAppError(err, 'Unable to load your user profile.'));
            }
          } finally {
            setProfileLoading(false);
            setAuthReady(true);
          }
        } else {
          setFirebaseUser(null);
          setProfile(null);
          setProfileLoading(false);
          setAuthReady(true);
        }
      });
    });

    return () => {
      disposed = true;
      unsubscribe?.();
    };
  }, [formatAppError, formatAuthError, updateProfileWithCache]);

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setIsSigningIn(true);
    try {
      await authPersistenceReady;
      const result = await signInWithPopup(auth, googleProvider);
      const cached = loadCachedProfile(result.user.uid);
      if (cached) {
        setProfile(cached);
      } else {
        setProfileLoading(true);
      }
      const loaded = await fetchUserProfile(result.user.uid);
      if (loaded) {
        updateProfileWithCache(loaded);
      }
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const isTopLevelWindow =
        typeof window !== 'undefined' && window.self === window.top;
      if (code === 'auth/popup-blocked' && isTopLevelWindow) {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirectErr) {
          setAuthError(formatAuthError(redirectErr, 'Google'));
          return;
        }
      }
      setAuthError(formatAuthError(err, 'Google'));
    } finally {
      setProfileLoading(false);
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
    } catch (err) {
      pushToast('error', formatAppError(err, 'Unable to sign out right now.'));
    }
  };

  if (!authReady || (firebaseUser && profileLoading && !profile)) {
    return <ScreenSpinner />;
  }

  if (!firebaseUser) {
    return (
      <>
        <LoginScreen
          isSigningIn={isSigningIn}
          authError={authError}
          onGoogleSignIn={handleGoogleSignIn}
          onDismissError={() => setAuthError(null)}
        />
        <ToastBanner toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  if (!profile) {
    return (
      <Suspense fallback={<ScreenSpinner />}>
        <OnboardingProfileScreen
          user={firebaseUser}
          onComplete={async (input) => {
            const created = await createUserProfile(firebaseUser, input);
            updateProfileWithCache(created);
          }}
          onSignOut={handleSignOut}
        />
        <ToastBanner toasts={toasts} onDismiss={dismissToast} />
      </Suspense>
    );
  }

  return (
    <Suspense fallback={<ScreenSpinner />}>
      <AuthenticatedWorkspace
        firebaseUser={firebaseUser}
        profile={profile}
        isOnline={isOnline}
        onUpdateProfileState={updateProfileWithCache}
        onSignOut={handleSignOut}
        pushToast={pushToast}
        formatAppError={formatAppError}
      />
      <ToastBanner toasts={toasts} onDismiss={dismissToast} />
    </Suspense>
  );
}
