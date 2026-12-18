import { useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SymbolViewProps } from 'expo-symbols';
import { AppIcon } from './app-icon';
import { AppButton } from './app-button';
import { AppText } from './app-text';
import { ConfirmActionModal } from './confirm-action-modal';
import { changePersonalChatHistory } from '@/services/personal-chat-history-service';
import { useAppTheme } from '@/theme';

type Props = {
  visible: boolean;
  userId: string;
  conversationId: string;
  name: string;
  isOnline: boolean;
  hasPendingMessages?: boolean;
  onClose: () => void;
  onDone?: (action: 'clear' | 'delete') => void;
  onOpenInfo?: () => void;
};

type ActionRowProps = {
  label: string;
  description: string;
  icon: SymbolViewProps['name'];
  danger?: boolean;
  disabled?: boolean;
  onPress: () => void;
};
function ActionRow({ label, description, icon, danger, disabled, onPress }: ActionRowProps) {
  const theme = useAppTheme();
  return <Pressable accessibilityRole="button" accessibilityLabel={`${label}. ${description}`}
    accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.actionRow, { backgroundColor: pressed ? theme.colors.surfaceMuted : 'transparent' }]}>
    <View style={[styles.actionIcon, { backgroundColor: theme.colors.surfaceMuted }]}>
      <AppIcon name={icon} size={21} color={danger ? theme.colors.danger : theme.colors.primary} />
    </View>
    <View style={styles.actionCopy}>
      <AppText variant="bodyStrong" tone={danger ? 'danger' : 'default'}>{label}</AppText>
      <AppText variant="caption" tone="secondary">{description}</AppText>
    </View>
  </Pressable>;
}

export function PersonalChatActionsModal(props: Props) {
  const theme = useAppTheme();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [action, setAction] = useState<'clear' | 'delete' | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const close = () => {
    if (busyRef.current) return;
    setAction(null);
    setError(null);
    props.onClose();
  };
  const confirm = async () => {
    if (!action || busyRef.current) return;
    if (!props.isOnline) { setAction(null); setError('Connect to the internet to update your chat.'); return; }
    if (props.hasPendingMessages) { setAction(null); setError('Send or retry your pending messages before clearing or deleting this chat.'); return; }
    busyRef.current = true;
    setBusy(true);
    try {
      await changePersonalChatHistory(props.userId, props.conversationId, action);
      setAction(null);
      setError(null);
      props.onClose();
      props.onDone?.(action);
    } catch (cause) {
      setAction(null);
      setError(cause instanceof Error ? cause.message : 'Unable to update your chat. Please try again.');
    } finally { busyRef.current = false; setBusy(false); }
  };
  return <>
    <Modal visible={props.visible && !action} transparent animationType="fade" onRequestClose={close}>
      <View style={[styles.backdrop, { backgroundColor: theme.colors.overlay,
        justifyContent: width >= 600 ? 'center' : 'flex-end',
        paddingBottom: Math.max(insets.bottom, 12), paddingTop: Math.max(insets.top, 12) }]}>
        <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="Close chat options" onPress={close} />
        <ScrollView accessibilityViewIsModal role="dialog" accessibilityLabel={`${props.name}, chat options`}
          style={[styles.card, { backgroundColor: theme.colors.surfaceRaised, maxHeight: height - insets.top - insets.bottom - 32 }]}
          contentContainerStyle={styles.sheetContent} showsVerticalScrollIndicator={false}>
          <View accessibilityElementsHidden style={[styles.handle, { backgroundColor: theme.colors.border }]} />
          <View style={styles.sheetHeader}>
            <AppText variant="heading" numberOfLines={2}>{props.name}</AppText>
            <AppText variant="caption" tone="secondary">Changes apply to your account only.</AppText>
          </View>
          {error ? <View accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.sheetHeader}><AppText tone="danger">{error}</AppText></View> : null}
          {props.onOpenInfo ? <ActionRow label="View info" description="Open profile or community details."
            icon={{ ios: 'info.circle', android: 'info', web: 'info' }} onPress={() => { close(); props.onOpenInfo?.(); }} /> : null}
          <ActionRow label="Clear chat" description="Clear your history and keep this chat."
            icon={{ ios: 'eraser', android: 'cleaning_services', web: 'cleaning_services' }} disabled={busy}
            onPress={() => { setError(null); setAction('clear'); }} />
          <ActionRow label="Delete chat" description="Hide this chat until a new message arrives." danger disabled={busy}
            icon={{ ios: 'trash', android: 'delete_outline', web: 'delete_outline' }}
            onPress={() => { setError(null); setAction('delete'); }} />
          <View style={[styles.cancel, { borderTopColor: theme.colors.divider }]}>
            <AppButton label="Cancel" variant="ghost" size="compact" onPress={close} />
          </View>
        </ScrollView>
      </View>
    </Modal>
    <ConfirmActionModal visible={props.visible && action !== null}
      title={action === 'delete' ? 'Delete chat for you?' : 'Clear chat for you?'}
      message={action === 'delete'
        ? 'Remove this chat and its existing history from your account. Other members keep their messages. You stay a member of any group. A new message will bring the chat back. This cannot be undone.'
        : 'Remove existing messages from your account and keep the chat in your list. Other members keep their messages. This cannot be undone.'}
      confirmLabel={action === 'delete' ? 'Delete chat' : 'Clear chat'} destructive loading={busy}
      onConfirm={() => void confirm()} onCancel={() => { if (!busyRef.current) setAction(null); }} />
  </>;
}
const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', paddingHorizontal: 12 },
  card: { width: '100%', maxWidth: 460, borderRadius: 24, flexGrow: 0 },
  sheetContent: { paddingTop: 10, paddingBottom: 8 },
  handle: { width: 32, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: 14 },
  sheetHeader: { paddingHorizontal: 20, gap: 4, paddingBottom: 12 },
  actionRow: { minHeight: 64, flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 20, gap: 14 },
  actionIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  actionCopy: { flex: 1, gap: 3 },
  cancel: { marginTop: 8, paddingTop: 6, paddingHorizontal: 12, borderTopWidth: StyleSheet.hairlineWidth },
});
