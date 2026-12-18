import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppButton, AppIcon, AppText, AppTextField, SurfaceCard } from '@/components/ui';
import { beginPasswordRecovery, requestPasswordRecovery, type PasswordRecovery } from '@/services/password-recovery-service';
import { isPasswordRecoveryUrl } from '@/utils/password-recovery';
import { useAppTheme } from '@/theme';

type Stage = 'request' | 'sent' | 'checking' | 'password' | 'done' | 'invalid';

export default function ResetPasswordScreen() {
  const theme = useAppTheme();
  const linkingUrl = Linking.useLinkingURL();
  const [stage, setStage] = useState<Stage>('request');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const mounted = useRef(false);
  const recovery = useRef<PasswordRecovery | null>(null);
  const operation = useRef<{ url: string; promise: Promise<PasswordRecovery> } | null>(null);
  const linkVersion = useRef(0);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; recovery.current = null; };
  }, []);

  useEffect(() => {
    if (!linkingUrl || !isPasswordRecoveryUrl(linkingUrl)) return;
    const version = ++linkVersion.current;
    recovery.current = null; setError(null); setPassword(''); setConfirmation(''); setStage('checking');
    // Reuse token verification when React replays an effect; OTP hashes are single use.
    if (operation.current?.url !== linkingUrl) operation.current = { url: linkingUrl, promise: beginPasswordRecovery(linkingUrl) };
    let active = true;
    void operation.current.promise.then((authorized) => {
      if (!active || version !== linkVersion.current) return;
      recovery.current = authorized; setStage('password');
    }).catch((cause: unknown) => {
      if (!active || version !== linkVersion.current) return;
      setError(cause instanceof Error ? cause.message : 'Unable to open the reset link.'); setStage('invalid');
    });
    return () => { active = false; };
  }, [linkingUrl]);

  const sendEmail = async () => {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true); setError(null);
    const version = linkVersion.current;
    try {
      await requestPasswordRecovery(email);
      if (mounted.current && version === linkVersion.current) setStage('sent');
    } catch (cause) {
      if (mounted.current && version === linkVersion.current) setError(cause instanceof Error ? cause.message : 'Unable to send the reset email.');
    } finally { busyRef.current = false; if (mounted.current) setBusy(false); }
  };

  const savePassword = async () => {
    const authorized = recovery.current;
    if (!authorized || busyRef.current) return;
    busyRef.current = true; setBusy(true); setError(null);
    const version = linkVersion.current;
    try {
      await authorized.updatePassword(password, confirmation);
      if (mounted.current && version === linkVersion.current) {
        recovery.current = null; setPassword(''); setConfirmation(''); setStage('done');
      }
    } catch (cause) {
      if (mounted.current && version === linkVersion.current) setError(cause instanceof Error ? cause.message : 'Unable to update the password.');
    } finally { busyRef.current = false; if (mounted.current) setBusy(false); }
  };

  const title = stage === 'sent' ? 'Check your email' : stage === 'password' ? 'Choose a new password'
    : stage === 'done' ? 'Password updated' : stage === 'checking' ? 'Checking your link' : 'Reset password';
  return <SafeAreaView style={[styles.flex, { backgroundColor: theme.colors.background }]}>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.flex}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <SurfaceCard style={styles.card}>
          <View style={[styles.icon, { backgroundColor: theme.colors.primarySoft }]}>
            <AppIcon name={{ ios: 'lock.rotation', android: 'lock_reset', web: 'lock_reset' }} size={28} color={theme.colors.primary} />
          </View>
          <AppText accessibilityRole="header" variant="heading">{title}</AppText>
          {stage === 'checking' ? <ActivityIndicator accessibilityLabel="Checking password reset link" color={theme.colors.primary} /> : null}
          {error ? <AppText accessibilityRole="alert" accessibilityLiveRegion="assertive" tone="danger">{error}</AppText> : null}
          {stage === 'request' ? <>
            <AppText variant="caption" tone="secondary">Enter your account email and we’ll send you a reset link.</AppText>
            <AppTextField label="Email" value={email} onChangeText={setEmail} autoComplete="email" keyboardType="email-address"
              autoCapitalize="none" autoCorrect={false} placeholder="you@example.com" editable={!busy}
              onSubmitEditing={() => void sendEmail()} />
            <AppButton label="Send reset email" loading={busy} onPress={() => void sendEmail()} />
          </> : null}
          {stage === 'sent' ? <AppText tone="secondary" accessibilityLiveRegion="polite">If an account exists for that email, you’ll receive a reset link. Open it on the phone with PulseChat installed.</AppText> : null}
          {stage === 'password' ? <>
            <AppText variant="caption" tone="secondary">Use at least 8 characters.</AppText>
            <AppTextField label="New password" value={password} onChangeText={setPassword} passwordToggle autoCapitalize="none" autoCorrect={false} autoComplete="new-password" editable={!busy} />
            <AppTextField label="Confirm password" value={confirmation} onChangeText={setConfirmation} passwordToggle autoCapitalize="none" autoCorrect={false} autoComplete="new-password" editable={!busy} onSubmitEditing={() => void savePassword()} />
            <AppButton label="Update password" loading={busy} onPress={() => void savePassword()} />
          </> : null}
          {stage === 'done' ? <AppText tone="secondary" accessibilityLiveRegion="polite">You can now sign in with your new password.</AppText> : null}
          {stage === 'invalid' ? <AppButton label="Request a new reset email" onPress={() => { setError(null); setStage('request'); }} /> : null}
          {stage !== 'checking' ? <AppButton label="Back to sign in" variant="ghost" disabled={busy} onPress={() => router.replace('/login')} /> : null}
        </SurfaceCard>
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}
const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { flexGrow: 1, justifyContent: 'center', padding: 22 },
  card: { padding: 22, gap: 16, width: '100%', maxWidth: 460, alignSelf: 'center' },
  icon: { width: 56, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
});
