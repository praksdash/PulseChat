import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';

import { AppButton } from './app-button';
import { AppText } from './app-text';
import { useAppTheme } from '@/theme';

type ConfirmActionModalProps = {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  loading?: boolean;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

export function ConfirmActionModal({
  visible,
  title,
  message,
  confirmLabel,
  cancelLabel = 'Cancel',
  loading = false,
  destructive = false,
  onConfirm,
  onCancel,
}: ConfirmActionModalProps) {
  const theme = useAppTheme();
  const { width, height, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const stackActions = width < 360 || fontScale > 1.3;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={[styles.backdrop, { backgroundColor: theme.colors.overlay, paddingTop: Math.max(20, insets.top), paddingBottom: Math.max(20, insets.bottom) }]}>
        {/*
          Keep the dismiss target as a sibling of the dialog card. React Native
          Web renders Pressable with accessibilityRole="button" as a native
          <button>. Wrapping the dialog would therefore create nested buttons
          once AppButton renders inside the card, which is invalid HTML and
          triggers React hydration/DOM warnings.
        */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close confirmation"
          disabled={loading}
          style={styles.dismissLayer}
          onPress={loading ? undefined : onCancel}
        />

        <ScrollView
          contentContainerStyle={styles.cardContent}
          accessibilityViewIsModal
          style={[
            styles.card,
            { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.border, maxHeight: height - insets.top - insets.bottom - 40 },
          ]}>
          <View style={styles.copy}>
            <AppText variant="heading">{title}</AppText>
            <AppText variant="body" tone="secondary">{message}</AppText>
          </View>

          <View style={[styles.actions, stackActions && styles.stacked]}>
            <View style={[styles.actionCell, stackActions && styles.stackedCell]}>
              <AppButton
                label={cancelLabel}
                variant="secondary"
                disabled={loading}
                onPress={onCancel}
              />
            </View>
            <View style={[styles.actionCell, stackActions && styles.stackedCell]}>
              <AppButton
                label={confirmLabel}
                variant={destructive ? 'danger' : 'primary'}
                loading={loading}
                onPress={onConfirm}
              />
            </View>
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  dismissLayer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    flexGrow: 0,
  },
  cardContent: { padding: 20, gap: 18 },
  stacked: { flexDirection: 'column' },
  stackedCell: { flex: 0 },
  copy: { gap: 8 },
  actions: { flexDirection: 'row', gap: 10 },
  actionCell: { flex: 1 },
});
