import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { AppIcon, AppText } from '@/components/ui';
import { useAppTheme } from '@/theme';

type VoiceCallControlsProps = {
  isMuted: boolean;
  isSpeakerEnabled: boolean;
  mediaDisabled?: boolean;
  busyControl?: 'mute' | 'speaker' | 'end' | null;
  onToggleMute: () => void;
  onToggleSpeaker: () => void;
  onEnd: () => void;
};

export function VoiceCallControls({
  isMuted,
  isSpeakerEnabled,
  mediaDisabled = false,
  busyControl = null,
  onToggleMute,
  onToggleSpeaker,
  onEnd,
}: VoiceCallControlsProps) {
  const theme = useAppTheme();
  const mediaBusy = busyControl !== null;

  return (
    <View style={styles.row} accessibilityLabel="Voice call controls">
      <View style={styles.action}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={isMuted ? 'Unmute microphone' : 'Mute microphone'}
          accessibilityState={{
            disabled: mediaDisabled || mediaBusy,
            selected: isMuted,
            busy: busyControl === 'mute',
          }}
          disabled={mediaDisabled || mediaBusy}
          onPress={onToggleMute}
          style={({ pressed }) => [
            styles.mediaButton,
            {
              backgroundColor: isMuted ? theme.colors.primary : theme.colors.surfaceMuted,
              borderColor: isMuted ? theme.colors.primary : theme.colors.border,
              opacity: mediaDisabled ? 0.48 : pressed ? 0.76 : 1,
            },
          ]}>
          {busyControl === 'mute' ? (
            <ActivityIndicator color={isMuted ? theme.colors.onPrimary : theme.colors.primary} />
          ) : (
            <AppIcon
              name={{
                ios: isMuted ? 'mic.slash.fill' : 'mic.fill',
                android: isMuted ? 'mic_off' : 'mic',
                web: isMuted ? 'mic_off' : 'mic',
              }}
              size={28}
              color={isMuted ? theme.colors.onPrimary : theme.colors.text}
            />
          )}
        </Pressable>
        <AppText variant="caption" tone="secondary">
          {isMuted ? 'Unmute' : 'Mute'}
        </AppText>
      </View>

      <View style={styles.action}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={isSpeakerEnabled ? 'Turn speaker off' : 'Turn speaker on'}
          accessibilityState={{
            disabled: mediaDisabled || mediaBusy,
            selected: isSpeakerEnabled,
            busy: busyControl === 'speaker',
          }}
          disabled={mediaDisabled || mediaBusy}
          onPress={onToggleSpeaker}
          style={({ pressed }) => [
            styles.mediaButton,
            {
              backgroundColor: isSpeakerEnabled
                ? theme.colors.primary
                : theme.colors.surfaceMuted,
              borderColor: isSpeakerEnabled ? theme.colors.primary : theme.colors.border,
              opacity: mediaDisabled ? 0.48 : pressed ? 0.76 : 1,
            },
          ]}>
          {busyControl === 'speaker' ? (
            <ActivityIndicator color={isSpeakerEnabled ? theme.colors.onPrimary : theme.colors.primary} />
          ) : (
            <AppIcon
              name={{ ios: 'speaker.wave.2.fill', android: 'volume_up', web: 'volume_up' }}
              size={28}
              color={isSpeakerEnabled ? theme.colors.onPrimary : theme.colors.text}
            />
          )}
        </Pressable>
        <AppText variant="caption" tone="secondary">Speaker</AppText>
      </View>

      <View style={styles.action}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="End voice call"
          accessibilityState={{ disabled: busyControl === 'end', busy: busyControl === 'end' }}
          disabled={busyControl === 'end'}
          onPress={onEnd}
          style={({ pressed }) => [
            styles.endButton,
            { backgroundColor: theme.colors.danger, opacity: pressed ? 0.78 : 1 },
          ]}>
          {busyControl === 'end' ? (
            <ActivityIndicator color={theme.colors.onDanger} />
          ) : (
            <AppIcon
              name={{ ios: 'phone.down.fill', android: 'call_end', web: 'call_end' }}
              size={30}
              color={theme.colors.onDanger}
            />
          )}
        </Pressable>
        <AppText variant="caption" tone="secondary">End</AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    width: '100%',
    maxWidth: 360,
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-around',
    gap: 10,
    flexWrap: 'wrap',
  },
  action: { minWidth: 78, alignItems: 'center', gap: 9 },
  mediaButton: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  endButton: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
