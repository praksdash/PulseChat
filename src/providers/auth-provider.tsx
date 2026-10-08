import type { Session, User } from '@supabase/supabase-js';
import { createContext, type PropsWithChildren, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';

import {
  isSupabaseConfigured,
  setSupabaseSessionAccessToken,
  supabase,
} from '@/lib/supabase';
import { clearChatMediaSignedUrlCache } from '@/services/media-service';
import { isRetryableNetworkError } from '@/services/network-error-service';
import { registerForPushNotifications, resumePushRegistration, suspendPushRegistration, unregisterNativePushNotifications } from '@/services/push-notification-service';
import { disableStoredExpoPushToken } from '@/services/push-token-service';
import type { Profile } from '@/types/profile';
import { AUTH_CONFIRMATION_REDIRECT_URL } from '@/utils/auth-callback';
import { getFriendlyAuthError } from '@/utils/auth-errors';
import { createSessionRestorer } from '@/utils/session-restorer';

export type SignUpResult = {
  error: string | null;
  requiresEmailConfirmation: boolean;
};

type AuthContextValue = {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  isAuthenticated: boolean;
  isInitializing: boolean;
  initializationError: string | null;
  retryInitialization: () => void;
  isProfileLoading: boolean;
  configurationError: string | null;
  signIn: (email: string, password: string) => Promise<string | null>;
  signUp: (displayName: string, email: string, password: string) => Promise<SignUpResult>;
  signOut: () => Promise<string | null>;
  refreshProfile: () => Promise<void>;
};

export const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const missingConfigurationMessage =
  'Supabase is not configured. Create .env from .env.example and add your project URL and publishable key.';

export function AuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [isInitializing, setIsInitializing] = useState(true);
  const [initializationError, setInitializationError] = useState<string | null>(null);
  const [restoreAttempt, setRestoreAttempt] = useState(0);
  const retryInitialization = useCallback(() => { setInitializationError(null); setIsInitializing(true); setRestoreAttempt(n => n + 1); }, []);
  const currentAccessTokenRef = useRef<string | null>(null);
  const [isProfileLoading, setIsProfileLoading] = useState(false);
  const signedUrlCacheOwnerRef = useRef<string | null>(null);
  const profileRequestSequenceRef = useRef(0);
  const sessionUserId = session?.user.id;

  const applySession = useCallback((nextSession: Session | null) => {
    // Update the native request fallback before rendering authenticated
    // screens, so their first RPC cannot race ahead of secure storage.
    setSupabaseSessionAccessToken(nextSession?.access_token);
    currentAccessTokenRef.current = nextSession?.access_token ?? null;
    setSession(nextSession);
  }, []);

  useEffect(() => {
    const nextOwner = sessionUserId ?? null;
    if (signedUrlCacheOwnerRef.current === nextOwner) return;
    clearChatMediaSignedUrlCache();
    signedUrlCacheOwnerRef.current = nextOwner;
  }, [sessionUserId]);

  const loadProfile = useCallback(async (userId: string) => {
    const requestId = ++profileRequestSequenceRef.current;
    setIsProfileLoading(true);
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, display_name, username, avatar_path, bio, created_at, updated_at')
        .eq('id', userId)
        .maybeSingle();

      if (error) {
        console.warn('Unable to load profile:', error.message);
        if (requestId === profileRequestSequenceRef.current) setProfile(null);
        return;
      }

      if (requestId === profileRequestSequenceRef.current) {
        setProfile((data as Profile | null) ?? null);
      }
    } finally {
      if (requestId === profileRequestSequenceRef.current) setIsProfileLoading(false);
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!sessionUserId || !isSupabaseConfigured) {
      setProfile(null);
      return;
    }
    await loadProfile(sessionUserId);
  }, [loadProfile, sessionUserId]);

  useEffect(() => {
    if (Platform.OS === 'web' || !isSupabaseConfigured) return;

    if (AppState.currentState === 'active') {
      void supabase.auth.startAutoRefresh();
    }

    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void supabase.auth.startAutoRefresh();
      } else {
        void supabase.auth.stopAutoRefresh();
      }
    });

    return () => {
      subscription.remove();
      void supabase.auth.stopAutoRefresh();
    };
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setIsInitializing(false);
      return;
    }

    const restorer = createSessionRestorer<Session>({
      read: async () => { const { data, error } = await supabase.auth.getSession(); if (error) throw error; return data.session; },
      ready: next => { applySession(next); setInitializationError(null); setIsInitializing(false); },
      failed: setInitializationError,
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event: string, nextSession: Session | null) => {
      restorer.sessionChanged(nextSession);
    });

    return () => {
      restorer.stop();
      subscription.unsubscribe();
    };
  }, [applySession, restoreAttempt]);

  useEffect(() => {
    if (Platform.OS === 'web' || !session?.access_token) return;
    const restoredSession = session;
    let active = true;
    // Validate after rendering, outside the Auth callback. Network/server
    // errors never delete the saved session or block the launch screen.
    void supabase.auth.getUser(restoredSession.access_token).then(async validation => {
      if (!active || currentAccessTokenRef.current !== restoredSession.access_token) return;
      if (validation.error?.status === 401 && !isRetryableNetworkError(validation.error)) {
        await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
      }
    }).catch(() => undefined);
    return () => { active = false; };
  }, [session]);

  useEffect(() => {
    if (!sessionUserId || !isSupabaseConfigured) {
      profileRequestSequenceRef.current += 1;
      setProfile(null);
      setIsProfileLoading(false);
      return;
    }
    setProfile((current) => current?.id === sessionUserId ? current : null);
    void loadProfile(sessionUserId);
  }, [loadProfile, sessionUserId]);

  const signIn = useCallback(async (email: string, password: string) => {
    if (!isSupabaseConfigured) return missingConfigurationMessage;

    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });

    if (data.session) applySession(data.session);
    return error ? getFriendlyAuthError(error) : null;
  }, [applySession]);

  const signUp = useCallback(async (displayName: string, email: string, password: string) => {
    if (!isSupabaseConfigured) {
      return { error: missingConfigurationMessage, requiresEmailConfirmation: false };
    }

    const { data, error } = await supabase.auth.signUp({
      email: email.trim().toLowerCase(),
      password,
      options: {
        ...(Platform.OS === 'web' ? {} : { emailRedirectTo: AUTH_CONFIRMATION_REDIRECT_URL }),
        data: {
          display_name: displayName.trim(),
        },
      },
    });

    if (error) {
      return { error: getFriendlyAuthError(error), requiresEmailConfirmation: false };
    }

    if (data.session) applySession(data.session);

    return {
      error: null,
      requiresEmailConfirmation: Boolean(data.user && !data.session),
    };
  }, [applySession]);

  const signOut = useCallback(async () => {
    if (!isSupabaseConfigured) return missingConfigurationMessage;

    suspendPushRegistration();

    try {
      await disableStoredExpoPushToken();
    } catch (pushError) {
      console.warn('Unable to disable push token during sign out:', pushError);
    }

    try {
      // Even if the database call above could not reach the network, unregister
      // the native installation so a signed-out device does not keep receiving
      // chat previews for the previous account.
      await unregisterNativePushNotifications();
    } catch (nativePushError) {
      console.warn('Unable to unregister native push notifications:', nativePushError);
    }

    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (error) {
      resumePushRegistration();
      void registerForPushNotifications().catch(() => undefined);
      return getFriendlyAuthError(error);
    }

    applySession(null);
    setProfile(null);
    return null;
  }, [applySession]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      profile,
      isAuthenticated: Boolean(session?.user),
      isInitializing,
      initializationError,
      retryInitialization,
      isProfileLoading,
      configurationError: isSupabaseConfigured ? null : missingConfigurationMessage,
      signIn,
      signUp,
      signOut,
      refreshProfile,
    }),
    [isInitializing, initializationError, retryInitialization, isProfileLoading, profile, refreshProfile, session, signIn, signOut, signUp],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
