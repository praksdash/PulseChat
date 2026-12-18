import { useEffect, useRef } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppButton, AppText } from '@/components/ui';
import { useAppTheme } from '@/theme';

type Props = { visible: boolean; name: string; onClose: () => void; onVoice: () => void; onVideo: () => void };
export function CallTypeModal({ visible, name, onClose, onVoice, onVideo }: Props) {
  const theme = useAppTheme();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const selected = useRef(false);
  useEffect(() => { if (!visible) selected.current = false; }, [visible]);
  const choose = (action: () => void) => {
    if (selected.current) return;
    selected.current = true;
    onClose(); action();
  };
  return <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
    <View style={[styles.backdrop, { backgroundColor: theme.colors.overlay, justifyContent: width >= 600 ? 'center' : 'flex-end', paddingBottom: Math.max(12, insets.bottom), paddingTop: Math.max(12, insets.top) }]}>
      <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="Close call options" onPress={onClose} />
      <ScrollView accessibilityViewIsModal role="dialog" accessibilityLabel={`Call ${name}`}
        style={[styles.card, { backgroundColor: theme.colors.surfaceRaised, maxHeight: height - insets.top - insets.bottom - 32 }]}
        contentContainerStyle={styles.content}>
        <View accessibilityElementsHidden style={[styles.handle, { backgroundColor: theme.colors.border }]} />
        <AppText accessibilityRole="header" variant="heading">Call {name}</AppText>
        <AppText variant="caption" tone="secondary">Choose how you’d like to connect.</AppText>
        <AppButton label="Voice call" variant="secondary" icon={{ ios: 'phone.fill', android: 'call', web: 'call' }} onPress={() => choose(onVoice)} />
        <AppButton label="Video call" variant="secondary" icon={{ ios: 'video.fill', android: 'videocam', web: 'videocam' }} onPress={() => choose(onVideo)} />
        <AppButton label="Cancel" variant="ghost" size="compact" onPress={onClose} />
      </ScrollView>
    </View>
  </Modal>;
}
const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', paddingHorizontal: 12 },
  card: { width: '100%', maxWidth: 440, borderRadius: 24, flexGrow: 0 },
  content: { padding: 20, gap: 14 },
  handle: { width: 32, height: 4, borderRadius: 2, alignSelf: 'center' },
});
