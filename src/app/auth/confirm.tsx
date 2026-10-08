import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton, AppIcon, AppText, SurfaceCard } from '@/components/ui';
import { completeEmailConfirmationCallback } from '@/services/auth-callback-service';
import { useAppTheme } from '@/theme';

type ConfirmationState =
  | { status: 'checking'; message: string }
  | { status: 'success'; message: string }
  | { status: 'error'; message: string };

export default function ConfirmEmailScreen() {
  const theme = useAppTheme();
  const linkingUrl = Linking.useLinkingURL();
  const processedUrlRef = useRef<string | null>(null);
  const [state, setState] = useState<ConfirmationState>({
    status: 'checking',
    message: 'Confirming your email securely…',
  });

  useEffect(() => {
    if (!linkingUrl || processedUrlRef.current === linkingUrl) return;
    processedUrlRef.current = linkingUrl;
    let active = true;

    void completeEmailConfirmationCallback(linkingUrl).then((result) => {
      if (!active) return;
      setState(result.error
        ? { status: 'error', message: result.error }
        : { status: 'success', message: 'Your email is confirmed. PulseChat is ready.' });
    }).catch(() => {
      if (active) {
        setState({
          status: 'error',
          message: 'PulseChat could not complete email confirmation. Please try signing in.',
        });
      }
    });

    return () => { active = false; };
  }, [linkingUrl]);

  const isChecking = state.status === 'checking';
  const isSuccess = state.status === 'success';

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.colors.background }]}>
      <View style={styles.content}>
        <SurfaceCard style={styles.card}>
          <View style={[
            styles.iconShell,
            { backgroundColor: isSuccess ? theme.colors.surfaceMuted : theme.colors.primarySoft },
          ]}>
            {isChecking ? (
              <ActivityIndicator
                accessibilityLabel="Confirming email"
                accessibilityRole="progressbar"
                color={theme.colors.primary}
                size="large"
              />
            ) : (
              <AppIcon
                name={isSuccess
                  ? { ios: 'checkmark.shield.fill', android: 'verified_user', web: 'verified_user' }
                  : { ios: 'exclamationmark.triangle.fill', android: 'warning', web: 'warning' }}
                size={34}
                color={isSuccess ? theme.colors.success : theme.colors.danger}
              />
            )}
          </View>
          <AppText variant="title" style={styles.centerText}>
            {isChecking ? 'Confirming email' : isSuccess ? 'Email confirmed' : 'Confirmation unavailable'}
          </AppText>
          <AppText tone={state.status === 'error' ? 'danger' : 'secondary'} style={styles.centerText}>
            {state.message}
          </AppText>
          {!isChecking ? (
            <View style={styles.action}>
              <AppButton
                label={isSuccess ? 'Continue to PulseChat' : 'Back to sign in'}
                onPress={() => router.replace(isSuccess ? '/chats' : '/login')}
              />
            </View>
          ) : null}
        </SurfaceCard>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: { flex: 1, justifyContent: 'center', paddingHorizontal: 22, paddingBottom: 40 },
  card: { alignItems: 'center', gap: 14, paddingHorizontal: 22, paddingVertical: 28 },
  iconShell: { width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center' },
  centerText: { textAlign: 'center' },
  action: { width: '100%', marginTop: 8 },
});
