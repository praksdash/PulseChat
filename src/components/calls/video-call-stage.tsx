import { StyleSheet, View } from 'react-native';

import { AppIcon, AppText } from '@/components/ui';
import { useAppTheme } from '@/theme';
import type { CallVideoTracks } from '@/types/call';

type VideoCallStageProps = {
  tracks: CallVideoTracks;
  peerName: string;
  cameraEnabled: boolean;
  frontCamera: boolean;
};

// Web/static fallback. Metro replaces this file with the native renderer on
// Android; the fallback intentionally contains no LiveKit imports.
export function VideoCallStage({ peerName }: VideoCallStageProps) {
  const theme = useAppTheme();
  return (
    <View style={[styles.stage, { backgroundColor: theme.colors.surfaceMuted }]}>
      <AppIcon
        name={{ ios: 'video.slash.fill', android: 'videocam_off', web: 'videocam_off' }}
        size={48}
        color={theme.colors.textSecondary}
      />
      <AppText tone="secondary">{peerName}&apos;s video is unavailable.</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 },
});
