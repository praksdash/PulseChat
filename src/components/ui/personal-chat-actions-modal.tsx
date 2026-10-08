import { useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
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

export function PersonalChatActionsModal(props: Props) {
  const theme = useAppTheme();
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
      <View style={[styles.backdrop, { backgroundColor: theme.colors.overlay }]}>
        <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="Close chat options" onPress={close} />
        <View accessibilityViewIsModal style={[styles.card, { backgroundColor: theme.colors.surfaceRaised }]}>
          <AppText variant="heading" numberOfLines={2}>{props.name}</AppText>
          <AppText tone="secondary">Manage this chat for your account.</AppText>
          {error ? <View accessibilityRole="alert"><AppText tone="danger">{error}</AppText></View> : null}
          {props.onOpenInfo ? <AppButton label="View info" variant="secondary" onPress={() => { close(); props.onOpenInfo?.(); }} /> : null}
          <AppButton label="Clear chat" variant="secondary" disabled={busy} onPress={() => { setError(null); setAction('clear'); }} />
          <AppButton label="Delete chat" variant="danger" disabled={busy} onPress={() => { setError(null); setAction('delete'); }} />
          <AppButton label="Cancel" variant="secondary" onPress={close} />
        </View>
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
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  card: { width: '100%', maxWidth: 420, borderRadius: 22, padding: 20, gap: 14 },
});
