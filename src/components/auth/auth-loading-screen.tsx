import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton, AppIcon, AppText } from '@/components/ui';
import { useAppTheme } from '@/theme';

export function AuthLoadingScreen({ error, onRetry }: { error?: string | null; onRetry?: () => void }) {
  const theme = useAppTheme();

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.colors.background }]}>
      <View style={styles.content}>
        <View style={[styles.logo, { backgroundColor: theme.colors.primary }]}> 
          <AppIcon
            name={{ ios: 'bubble.left.and.bubble.right.fill', android: 'forum', web: 'forum' }}
            size={32}
            color={theme.colors.onPrimary}
          />
        </View>
        <AppText variant="heading">PulseChat</AppText>
        {!error ? <ActivityIndicator
          accessibilityLabel="Restoring your secure session"
          accessibilityRole="progressbar"
          size="small"
          color={theme.colors.primary}
        /> : null}
        <AppText variant="caption" tone="secondary" accessibilityLiveRegion="polite">{error ?? 'Restoring your secure session…'}</AppText>
        {error ? <AppButton label="Try again" onPress={onRetry} /> : null}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: { flex: 1, padding: 24, alignItems: 'center', justifyContent: 'center', gap: 12 },
  logo: { width: 66, height: 66, borderRadius: 21, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
});
