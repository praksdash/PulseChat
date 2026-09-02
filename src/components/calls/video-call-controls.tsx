import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { AppIcon, AppText } from '@/components/ui';
import { useAppTheme } from '@/theme';

export type VideoCallBusyControl =
  | 'mute'
  | 'speaker'
  | 'camera'
  | 'switch'
  | 'end'
  | null;

type VideoCallControlsProps = {
  isMuted: boolean;
  isSpeakerEnabled: boolean;
  isCameraEnabled: boolean;
  mediaDisabled?: boolean;
  busyControl?: VideoCallBusyControl;
  onToggleMute: () => void;
  onToggleSpeaker: () => void;
  onToggleCamera: () => void;
  onSwitchCamera: () => void;
  onEnd: () => void;
};

export function VideoCallControls({
  isMuted,
  isSpeakerEnabled,
  isCameraEnabled,
  mediaDisabled = false,
  busyControl = null,
  onToggleMute,
  onToggleSpeaker,
  onToggleCamera,
  onSwitchCamera,
  onEnd,
}: VideoCallControlsProps) {
  const theme = useAppTheme();
  const mediaBusy = busyControl !== null;

  const actions = [
    {
      key: 'mute',
      label: isMuted ? 'Unmute' : 'Mute',
      accessibilityLabel: isMuted ? 'Unmute microphone' : 'Mute microphone',
      selected: isMuted,
      disabled: mediaDisabled || mediaBusy,
      icon: {
        ios: isMuted ? 'mic.slash.fill' : 'mic.fill',
        android: isMuted ? 'mic_off' : 'mic',
        web: isMuted ? 'mic_off' : 'mic',
      },
      onPress: onToggleMute,
    },
    {
      key: 'camera',
      label: isCameraEnabled ? 'Camera off' : 'Camera on',
      accessibilityLabel: isCameraEnabled ? 'Turn camera off' : 'Turn camera on',
      selected: !isCameraEnabled,
      disabled: mediaDisabled || mediaBusy,
      icon: {
        ios: isCameraEnabled ? 'video.fill' : 'video.slash.fill',
        android: isCameraEnabled ? 'videocam' : 'videocam_off',
        web: isCameraEnabled ? 'videocam' : 'videocam_off',
      },
      onPress: onToggleCamera,
    },
    {
      key: 'switch',
      label: 'Flip',
      accessibilityLabel: 'Switch front and rear camera',
      selected: false,
      disabled: mediaDisabled || mediaBusy || !isCameraEnabled,
      icon: { ios: 'camera.rotate.fill', android: 'cameraswitch', web: 'cameraswitch' },
      onPress: onSwitchCamera,
    },
    {
      key: 'speaker',
      label: 'Speaker',
      accessibilityLabel: isSpeakerEnabled ? 'Turn speaker off' : 'Turn speaker on',
      selected: isSpeakerEnabled,
      disabled: mediaDisabled || mediaBusy,
      icon: { ios: 'speaker.wave.2.fill', android: 'volume_up', web: 'volume_up' },
      onPress: onToggleSpeaker,
    },
  ] as const;

  return (
    <View style={styles.shell} accessibilityLabel="Video call controls">
      <View style={styles.row}>
        {actions.map((action) => (
          <View key={action.key} style={styles.action}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={action.accessibilityLabel}
              accessibilityState={{
                disabled: action.disabled,
                selected: action.selected,
                busy: busyControl === action.key,
              }}
              disabled={action.disabled}
              onPress={action.onPress}
              style={({ pressed }) => [
                styles.mediaButton,
                {
                  backgroundColor: action.selected
                    ? theme.colors.primary
                    : theme.colors.surfaceMuted,
                  borderColor: action.selected ? theme.colors.primary : theme.colors.border,
                  opacity: action.disabled ? 0.48 : pressed ? 0.76 : 1,
                },
              ]}>
              {busyControl === action.key ? (
                <ActivityIndicator color={theme.colors.primary} />
              ) : (
                <AppIcon
                  name={action.icon}
                  size={25}
                  color={action.selected ? theme.colors.onPrimary : theme.colors.text}
                />
              )}
            </Pressable>
            <AppText variant="micro" tone="secondary">{action.label}</AppText>
          </View>
        ))}

        <View style={styles.action}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="End video call"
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
                size={28}
                color={theme.colors.onDanger}
              />
            )}
          </Pressable>
          <AppText variant="micro" tone="secondary">End</AppText>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: { width: '100%', alignItems: 'center' },
  row: {
    width: '100%',
    maxWidth: 420,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    justifyContent: 'center',
    gap: 12,
  },
  action: { width: 58, alignItems: 'center', gap: 6 },
  mediaButton: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  endButton: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
