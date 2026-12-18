import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { AuthLoadingScreen } from '@/components/auth';
import { DiagnosticsBridge } from '@/components/auth/diagnostics-bridge';
import { AppErrorBoundary } from '@/components/system/app-error-boundary';
import { useAuth } from '@/hooks/use-auth';
import { AuthProvider } from '@/providers/auth-provider';
import { ConnectivityProvider } from '@/providers/connectivity-provider';
import { registerCallNotificationTask } from '@/services/call-notification-task';
import { ThemeProvider, useAppTheme } from '@/theme';

function RootNavigator() {
  const theme = useAppTheme();
  const { isAuthenticated, isInitializing, initializationError, retryInitialization } = useAuth();
  useEffect(() => { void registerCallNotificationTask(); }, []);

  if (isInitializing || initializationError) {
    return <AuthLoadingScreen error={initializationError} onRetry={retryInitialization} />;
  }

  return (
    <>
      <StatusBar style={theme.isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: theme.colors.background },
          animation: 'fade',
        }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="auth/confirm" />
        <Stack.Screen name="auth/reset-password" />
        <Stack.Protected guard={!isAuthenticated}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>

        <Stack.Protected guard={isAuthenticated}>
          <Stack.Screen name="(app)" />
        </Stack.Protected>
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <AppErrorBoundary>
      <ThemeProvider>
        <ConnectivityProvider>
          <AuthProvider>
            <DiagnosticsBridge />
            <RootNavigator />
          </AuthProvider>
        </ConnectivityProvider>
      </ThemeProvider>
    </AppErrorBoundary>
  );
}
