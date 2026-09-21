import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  AppButton,
  AppIcon,
  AppText,
  Avatar,
  ConfirmActionModal,
  EmptyState,
  SurfaceCard,
} from '@/components/ui';
import {
  listCommunityMemberAccess,
  setCommunityMemberSuspension,
} from '@/services/community-service';
import { getAuthenticatedRequestError } from '@/services/network-error-service';
import { getAvatarPublicUrl } from '@/services/profile-service';
import { useAppTheme } from '@/theme';
import type { CommunityMemberAccess } from '@/types/community';

type PendingChange = {
  member: CommunityMemberAccess;
  suspended: boolean;
};

export default function CommunityMemberAccessScreen() {
  const theme = useAppTheme();
  const params = useLocalSearchParams<{ communityId?: string | string[] }>();
  const communityId = Array.isArray(params.communityId) ? params.communityId[0] : params.communityId;
  const [members, setMembers] = useState<CommunityMemberAccess[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [pendingChange, setPendingChange] = useState<PendingChange | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadMembers = useCallback(async (refresh = false) => {
    if (!communityId) {
      setError('This community link is invalid.');
      setIsLoading(false);
      return;
    }
    if (refresh) setIsRefreshing(true);
    else setIsLoading(true);
    setError(null);
    try {
      setMembers(await listCommunityMemberAccess(communityId));
    } catch (loadError) {
      setError(getAuthenticatedRequestError(
        loadError,
        'Unable to load member access right now.',
      ));
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [communityId]);

  useFocusEffect(useCallback(() => {
    void loadMembers();
  }, [loadMembers]));

  const saveChange = async () => {
    if (!communityId || !pendingChange || busyUserId) return;
    const { member, suspended } = pendingChange;
    setPendingChange(null);
    setBusyUserId(member.member_user_id);
    setError(null);
    setNotice(null);
    try {
      const result = await setCommunityMemberSuspension({
        communityId,
        userId: member.member_user_id,
        expectedVersion: member.membership_version,
        suspended,
      });
      setMembers((current) => current.map((item) => item.member_user_id === member.member_user_id
        ? {
          ...item,
          membership_status: result.membership_status === 'suspended' ? 'suspended' : 'approved',
          membership_version: result.membership_version ?? item.membership_version,
          is_verified: suspended ? false : item.is_verified,
          status_changed_at: new Date().toISOString(),
        }
        : item));
      setNotice(suspended
        ? `${member.display_name}'s community access was suspended.`
        : `${member.display_name}'s community access was restored.`);
    } catch (changeError) {
      const message = changeError instanceof Error
        ? changeError.message
        : 'PulseChat could not change this member access. Please try again.';
      setError(message);
      if (message.includes('changed since it was loaded') || message.includes('no longer available')) {
        await loadMembers(true);
      }
    } finally {
      setBusyUserId(null);
    }
  };

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={[styles.safeArea, { backgroundColor: theme.colors.background }]}>
      <View style={styles.topBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back to community profile"
          onPress={() => router.canGoBack()
            ? router.back()
            : router.replace({ pathname: '/communities/[communityId]', params: { communityId: communityId ?? '' } })}
          style={styles.roundButton}>
          <AppIcon
            name={{ ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' }}
            size={24}
            color={theme.colors.text}
          />
        </Pressable>
        <View style={styles.headerCopy}>
          <AppText accessibilityRole="header" variant="heading">Member access</AppText>
          <AppText variant="caption" tone="secondary">Suspend or restore ordinary members</AppText>
        </View>
      </View>

      {isLoading && members.length === 0 ? (
        <View style={styles.centerState}>
          <ActivityIndicator
            accessibilityLabel="Loading member access"
            accessibilityRole="progressbar"
            color={theme.colors.primary}
            size="large"
          />
          <AppText variant="caption" tone="secondary">Loading members…</AppText>
        </View>
      ) : error && members.length === 0 ? (
        <View style={styles.centerState}>
          <EmptyState
            icon={{ ios: 'lock.shield', android: 'shield', web: 'shield' }}
            title="Member access unavailable"
            description={error}
          />
          <View style={styles.actionWidth}>
            <AppButton label="Try again" variant="secondary" onPress={() => void loadMembers()} />
          </View>
        </View>
      ) : (
        <FlatList
          data={members}
          keyExtractor={(item) => item.member_user_id}
          refreshControl={(
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={() => void loadMembers(true)}
              tintColor={theme.colors.primary}
            />
          )}
          contentContainerStyle={members.length ? styles.listContent : styles.emptyContent}
          ListHeaderComponent={(
            <View style={styles.headerSections}>
              <SurfaceCard style={styles.guidanceCard}>
                <AppIcon
                  name={{ ios: 'person.crop.circle.badge.xmark', android: 'person_off', web: 'person_off' }}
                  size={24}
                  color={theme.colors.primary}
                />
                <View style={styles.guidanceCopy}>
                  <AppText variant="bodyStrong">Use suspension for access control</AppText>
                  <AppText variant="caption" tone="secondary">
                    Suspension immediately removes community access but preserves the membership record. Restoring access does not restore a previous verified-resident badge.
                  </AppText>
                </View>
              </SurfaceCard>
              {notice ? (
                <View
                  accessibilityLiveRegion="polite"
                  style={[styles.messageBox, { backgroundColor: theme.colors.primarySoft }]}>
                  <AppText variant="caption" tone="primary">{notice}</AppText>
                </View>
              ) : null}
              {error ? (
                <View
                  accessibilityRole="alert"
                  accessibilityLiveRegion="assertive"
                  style={[styles.messageBox, { backgroundColor: theme.colors.surfaceMuted }]}>
                  <AppText variant="caption" tone="danger">{error}</AppText>
                </View>
              ) : null}
            </View>
          )}
          ListEmptyComponent={(
            <View style={styles.emptyState}>
              <EmptyState
                icon={{ ios: 'person.2', android: 'group', web: 'group' }}
                title="No ordinary members"
                description="Approved or suspended ordinary members will appear here. Owners and administrators are protected from this action."
              />
            </View>
          )}
          renderItem={({ item }) => {
            const isSuspended = item.membership_status === 'suspended';
            const busy = busyUserId === item.member_user_id;
            return (
              <SurfaceCard style={styles.memberCard}>
                <View style={styles.identityRow}>
                  <Avatar
                    name={item.display_name}
                    uri={getAvatarPublicUrl(item.avatar_path)}
                    size={54}
                  />
                  <View style={styles.identityCopy}>
                    <AppText variant="bodyStrong" numberOfLines={1}>{item.display_name}</AppText>
                    {item.username ? (
                      <AppText variant="caption" tone="secondary" numberOfLines={1}>@{item.username}</AppText>
                    ) : null}
                    {item.building_label || item.unit_label ? (
                      <AppText variant="micro" tone="tertiary" numberOfLines={1}>
                        {[item.building_label, item.unit_label].filter(Boolean).join(' · ')}
                      </AppText>
                    ) : null}
                  </View>
                  <View style={[
                    styles.statusBadge,
                    { backgroundColor: isSuspended ? theme.colors.surfaceMuted : theme.colors.primarySoft },
                  ]}>
                    <AppText variant="micro" tone={isSuspended ? 'danger' : 'primary'}>
                      {isSuspended ? 'Suspended' : 'Active'}
                    </AppText>
                  </View>
                </View>
                <AppButton
                  label={isSuspended ? 'Restore community access' : 'Suspend community access'}
                  variant={isSuspended ? 'secondary' : 'danger'}
                  loading={busy}
                  disabled={Boolean(busyUserId) && !busy}
                  onPress={() => setPendingChange({ member: item, suspended: !isSuspended })}
                />
              </SurfaceCard>
            );
          }}
        />
      )}

      <ConfirmActionModal
        visible={Boolean(pendingChange)}
        title={pendingChange?.suspended ? 'Suspend member access?' : 'Restore member access?'}
        message={pendingChange?.suspended
          ? `${pendingChange.member.display_name} will immediately lose access to this community. Their membership record will be preserved.`
          : `${pendingChange?.member.display_name ?? 'This member'} will regain approved-member access. Any previous verified-resident badge stays removed until an administrator verifies the unit claim again.`}
        confirmLabel={pendingChange?.suspended ? 'Suspend access' : 'Restore access'}
        destructive={pendingChange?.suspended === true}
        loading={Boolean(busyUserId)}
        onConfirm={() => void saveChange()}
        onCancel={() => setPendingChange(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  topBar: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 8,
  },
  roundButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCopy: { flex: 1, gap: 1 },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 22,
    paddingBottom: 70,
    gap: 18,
  },
  actionWidth: { width: '100%', maxWidth: 300 },
  listContent: { padding: 16, paddingBottom: 36, gap: 12 },
  emptyContent: { flexGrow: 1, padding: 16, paddingBottom: 36 },
  headerSections: { gap: 12 },
  guidanceCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 15 },
  guidanceCopy: { flex: 1, gap: 3 },
  messageBox: { borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  emptyState: { flex: 1, justifyContent: 'center', paddingBottom: 70 },
  memberCard: { padding: 16, gap: 14 },
  identityRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  identityCopy: { flex: 1, gap: 2 },
  statusBadge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
});
