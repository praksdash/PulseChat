import { VideoTrack, type TrackReference } from '@livekit/react-native';
import { StyleSheet, View } from 'react-native';

import { AppIcon, AppText } from '@/components/ui';
import { useAppTheme } from '@/theme';
import type { CallVideoTrackReference, CallVideoTracks } from '@/types/call';

type VideoCallStageProps = {
  tracks: CallVideoTracks;
  peerName: string;
  cameraEnabled: boolean;
  frontCamera: boolean;
};

function trackReference(value: CallVideoTrackReference | null) {
  return value as TrackReference | null;
}

export function VideoCallStage({
  tracks,
  peerName,
  cameraEnabled,
  frontCamera,
}: VideoCallStageProps) {
  const theme = useAppTheme();
  const remoteTrack = trackReference(tracks.remote);
  const localTrack = trackReference(tracks.local);

  return (
    <View style={[styles.stage, { backgroundColor: theme.colors.surfaceMuted }]}>
      {remoteTrack ? (
        <VideoTrack trackRef={remoteTrack} style={styles.remoteVideo} objectFit="cover" />
      ) : (
        <View style={styles.remotePlaceholder}>
          <AppIcon
            name={{ ios: 'video.slash.fill', android: 'videocam_off', web: 'videocam_off' }}
            size={48}
            color={theme.colors.textSecondary}
          />
          <AppText tone="secondary">Waiting for {peerName}&apos;s camera…</AppText>
        </View>
      )}

      {cameraEnabled && localTrack ? (
        <View
          accessibilityLabel="Your camera preview"
          style={[styles.localShell, { borderColor: theme.colors.border }]}>
          <VideoTrack
            trackRef={localTrack}
            style={styles.localVideo}
            objectFit="cover"
            mirror={frontCamera}
            zOrder={1}
          />
        </View>
      ) : (
        <View
          accessibilityLabel="Your camera is off"
          style={[
            styles.localShell,
            styles.localPlaceholder,
            { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
          ]}>
          <AppIcon
            name={{ ios: 'video.slash.fill', android: 'videocam_off', web: 'videocam_off' }}
            size={26}
            color={theme.colors.textSecondary}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { flex: 1, overflow: 'hidden' },
  remoteVideo: StyleSheet.absoluteFill,
  remotePlaceholder: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 },
  localShell: {
    position: 'absolute',
    top: 18,
    right: 16,
    width: 108,
    height: 152,
    borderRadius: 16,
    borderWidth: 2,
    overflow: 'hidden',
  },
  localVideo: { width: '100%', height: '100%' },
  localPlaceholder: { alignItems: 'center', justifyContent: 'center' },
});
