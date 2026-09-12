import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Switch, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppButton, AppIcon, AppText, Avatar, SurfaceCard } from '@/components/ui';
import { useAuth } from '@/hooks/use-auth';
import { getMyCallPreferences, listMyCallHistory, updateMyCallPreferences } from '@/services/call-history-service';
import { useAppTheme } from '@/theme';
import type { CallHistoryEntry, CallPreferences } from '@/types/call-history';
import { CALL_HISTORY_PAGE_SIZE, callHistoryLabel, formatCallDuration, mergeCallHistory } from '@/utils/call-history';

export default function CallsScreen() {
  const { user } = useAuth();
  return user ? <CallHistoryContent key={user.id} /> : null;
}
function CallHistoryContent() {
  const theme = useAppTheme();
  const [entries, setEntries] = useState<CallHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preferences, setPreferences] = useState<CallPreferences | null>(null);
  const [preferenceError, setPreferenceError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const requestRef = useRef<AbortController | null>(null);
  const alive = useRef(true);
  const preferenceRevision = useRef(0);
  const entriesRef = useRef<CallHistoryEntry[]>([]);
  const load = useCallback(async (more = false) => {
    if (more && requestRef.current) return;
    requestRef.current?.abort();
    const controller = new AbortController(); requestRef.current = controller;
    setLoading(true); setError(null);
    try {
      const rows = await listMyCallHistory(more ? entriesRef.current.at(-1) : undefined, controller.signal);
      if (!alive.current || controller.signal.aborted) return;
      const next = more ? mergeCallHistory(entriesRef.current, rows) : rows;
      entriesRef.current = next; setEntries(next); setHasMore(rows.length === CALL_HISTORY_PAGE_SIZE);
    } catch { if (alive.current && !controller.signal.aborted) setError('Unable to load call history. Check your connection and retry.'); }
    finally { if (requestRef.current === controller) { requestRef.current = null; if (alive.current) setLoading(false); } }
  }, []);
  const loadPreferences = useCallback(async () => {
    const revision = ++preferenceRevision.current;
    try {
      const next = await getMyCallPreferences();
      if (alive.current && revision === preferenceRevision.current) { setPreferences(next); setPreferenceError(null); }
    } catch { if (alive.current && revision === preferenceRevision.current) setPreferenceError('Call privacy settings are unavailable.'); }
  }, []);
  useFocusEffect(useCallback(() => {
    alive.current = true; setSaving(savingRef.current); void load(); void loadPreferences();
    return () => { alive.current = false; requestRef.current?.abort(); preferenceRevision.current += 1; };
  }, [load, loadPreferences]));
  const save = async (next: CallPreferences) => {
    if (savingRef.current) return;
    savingRef.current = true;
    const revision = ++preferenceRevision.current; setSaving(true);
    try {
      const saved = await updateMyCallPreferences(next);
      if (alive.current && revision === preferenceRevision.current) { setPreferences(saved); setPreferenceError(null); }
    } catch { if (alive.current) setPreferenceError('Unable to save. Your previous choice is unchanged.'); }
    finally { savingRef.current = false; if (alive.current) setSaving(false); }
  };
  return <SafeAreaView style={[styles.screen, { backgroundColor: theme.colors.background }]}>
    <View style={styles.header}>
      <AppButton label="Back" fullWidth={false} variant="ghost" onPress={() => router.canGoBack() ? router.back() : router.replace('/profile')} />
      <AppText variant="heading">Calls</AppText>
    </View>
    <FlatList data={entries} keyExtractor={entry => entry.call_session_id} contentContainerStyle={styles.content}
      refreshing={loading && entries.length > 0} onRefresh={() => void load()}
      ListHeaderComponent={<SurfaceCard style={styles.privacy}>
        <AppText variant="subheading">Call privacy</AppText>
        {preferences ? <>
          <View style={styles.toggle}><AppText style={styles.copy}>Allow incoming voice and video calls</AppText>
            <Switch accessibilityLabel="Allow incoming calls" disabled={saving} value={preferences.allow_incoming_calls} onValueChange={value => void save({ ...preferences, allow_incoming_calls: value })} /></View>
          <View style={styles.toggle}><AppText style={styles.copy}>Show caller name in call notifications</AppText>
            <Switch accessibilityLabel="Show caller name in call notifications" disabled={saving} value={preferences.show_caller_on_lock_screen} onValueChange={value => void save({ ...preferences, show_caller_on_lock_screen: value })} /></View>
        </> : !preferenceError ? <AppText tone="secondary">Loading call privacy…</AppText> : null}
        {preferenceError ? <><AppText tone="danger" accessibilityRole="alert">{preferenceError}</AppText><AppButton label="Retry privacy settings" variant="secondary" onPress={() => void loadPreferences()} /></> : null}
        <AppText variant="micro" tone="secondary">Calls require an existing direct chat. Blocking stops calls in either direction. Turning incoming calls off cancels ringing invitations.</AppText>
        <AppText variant="micro" tone="secondary">History is private to both participants and retained for 90 days. Calls have a two-hour limit.</AppText>
      </SurfaceCard>}
      renderItem={({ item }) => <Pressable accessibilityRole="button" accessibilityLabel={`${item.peer_display_name}, ${item.direction} ${item.call_type} call, ${callHistoryLabel(item)}. Open chat.`}
        onPress={() => router.push({ pathname: '/chat/[conversationId]', params: { conversationId: item.conversation_id } })}
        style={[styles.row, { borderBottomColor: theme.colors.divider }]}>
        <Avatar name={item.peer_display_name} size={46} /><View style={styles.copy}>
          <AppText variant="bodyStrong">{item.peer_display_name}</AppText>
          <AppText variant="caption" tone={item.status === 'missed' && item.direction === 'incoming' ? 'danger' : 'secondary'}>
            {item.direction === 'incoming' ? 'Incoming' : 'Outgoing'} · {callHistoryLabel(item)}{item.duration_seconds !== null ? ` · ${formatCallDuration(item.duration_seconds)}` : ''}
          </AppText><AppText variant="micro" tone="secondary">{new Date(item.created_at).toLocaleString()}</AppText>
        </View><AppIcon name={item.call_type === 'video' ? { ios: 'video', android: 'videocam', web: 'videocam' } : { ios: 'phone', android: 'call', web: 'call' }} size={24} color={theme.colors.primary} />
      </Pressable>}
      ListEmptyComponent={!loading && !error ? <AppText style={styles.empty} tone="secondary">No call history yet. Start a call from a direct chat.</AppText> : null}
      ListFooterComponent={<View style={styles.footer}>
        {loading ? <ActivityIndicator accessibilityRole="progressbar" accessibilityLabel="Loading calls" color={theme.colors.primary} /> : null}
        {error ? <><AppText tone="danger" accessibilityRole="alert">{error}</AppText><AppButton label="Try again" variant="secondary" onPress={() => void load(entries.length > 0)} /></> : null}
        {!loading && !error && hasMore ? <AppButton label="Load older calls" variant="secondary" onPress={() => void load(true)} /> : null}
      </View>} />
  </SafeAreaView>;
}
const styles = StyleSheet.create({
  screen: { flex: 1 }, header: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 },
  content: { padding: 18, gap: 12, flexGrow: 1 }, privacy: { padding: 16, gap: 14 },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 }, copy: { flex: 1, gap: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 16, borderBottomWidth: StyleSheet.hairlineWidth },
  empty: { textAlign: 'center', padding: 24 }, footer: { padding: 16, gap: 12 },
});
