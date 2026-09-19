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
  listCommunityMemberVerifications,
  setCommunityMemberVerification,
} from '@/services/community-service';
import { getAuthenticatedRequestError } from '@/services/network-error-service';
import { getAvatarPublicUrl } from '@/services/profile-service';
import { useAppTheme } from '@/theme';
import type { CommunityMemberVerification, ResidentRelationship } from '@/types/community';

function relationshipLabel(relationship: ResidentRelationship | null) {
  if (relationship === 'owner') return 'Owner';
  if (relationship === 'tenant') return 'Tenant';
  if (relationship === 'family_member') return 'Family member';
  if (relationship === 'other') return 'Other';
  return 'Not supplied';
}

type PendingChange = {
  member: CommunityMemberVerification;
  verified: boolean;
};

export default function CommunityResidentVerificationScreen() {
  const theme = useAppTheme();
  const params = useLocalSearchParams<{ communityId?: string | string[] }>();
  const communityId = Array.isArray(params.communityId) ? params.communityId[0] : params.communityId;
  const [members, setMembers] = useState<CommunityMemberVerification[]>([]);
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
      setMembers(await listCommunityMemberVerifications(communityId));
    } catch (loadError) {
      setError(getAuthenticatedRequestError(
        loadError,
        'Unable to load resident verification right now.',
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
    const { member, verified } = pendingChange;
    setPendingChange(null);
    setBusyUserId(member.member_user_id);
    setError(null);
    setNotice(null);
    try {
      const result = await setCommunityMemberVerification({
        communityId,
        userId: member.member_user_id,
        expectedVersion: member.verification_version,
        verified,
      });
      setMembers((current) => current.map((item) => item.member_user_id === member.member_user_id
        ? {
          ...item,
          is_verified: Boolean(result.is_verified),
          verified_at: verified ? new Date().toISOString() : null,
          verification_version: result.verification_version ?? item.verification_version,
        }
        : item));
      setNotice(verified
        ? `${member.display_name}'s unit claim is verified for this community.`
        : `${member.display_name}'s verification was removed.`);
    } catch (changeError) {
      const message = changeError instanceof Error
        ? changeError.message
        : 'PulseChat could not save this verification. Please try again.';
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
          <AppText accessibilityRole="header" variant="heading">Resident verification</AppText>
          <AppText variant="caption" tone="secondary">Community-confirmed unit claims</AppText>
        </View>
      </View>

      {isLoading && members.length === 0 ? (
        <View style={styles.centerState}>
          <ActivityIndicator
            accessibilityLabel="Loading resident verification"
            accessibilityRole="progressbar"
            color={theme.colors.primary}
            size="large"
          />
          <AppText variant="caption" tone="secondary">Loading residents…</AppText>
        </View>
      ) : error && members.length === 0 ? (
        <View style={styles.centerState}>
          <EmptyState
            icon={{ ios: 'lock.shield', android: 'shield', web: 'shield' }}
            title="Verification unavailable"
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
                  name={{ ios: 'checkmark.shield.fill', android: 'verified_user', web: 'verified_user' }}
                  size={24}
                  color={theme.colors.primary}
                />
                <View style={styles.guidanceCopy}>
                  <AppText variant="bodyStrong">Check society records offline</AppText>
                  <AppText variant="caption" tone="secondary">
                    Verify only a building/unit claim you can confirm. This is a community badge, not government-ID verification. Do not upload identity documents.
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
                icon={{ ios: 'person.2.slash', android: 'group_off', web: 'group_off' }}
                title="No resident claims"
                description="Approved residents with a submitted building and unit claim will appear here."
              />
            </View>
          )}
          renderItem={({ item }) => {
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
                  </View>
                  <View style={[
                    styles.statusBadge,
                    { backgroundColor: item.is_verified ? theme.colors.primarySoft : theme.colors.surfaceMuted },
                  ]}>
                    <AppText variant="micro" tone={item.is_verified ? 'primary' : 'secondary'}>
                      {item.is_verified ? 'Verified' : 'Unverified'}
                    </AppText>
                  </View>
                </View>

                <View style={[styles.claimBox, { backgroundColor: theme.colors.surfaceMuted }]}>
                  <View style={styles.claimRow}>
                    <AppText variant="caption" tone="secondary">Building or block</AppText>
                    <AppText variant="captionStrong">{item.building_label}</AppText>
                  </View>
                  <View style={styles.claimRow}>
                    <AppText variant="caption" tone="secondary">Flat, house or unit</AppText>
                    <AppText variant="captionStrong">{item.unit_label}</AppText>
                  </View>
                  <View style={styles.claimRow}>
                    <AppText variant="caption" tone="secondary">Relationship</AppText>
                    <AppText variant="captionStrong">{relationshipLabel(item.resident_relationship)}</AppText>
                  </View>
                </View>

                {item.is_self ? (
                  <AppText variant="caption" tone="secondary">
                    Another owner or administrator must verify your claim.
                  </AppText>
                ) : (
                  <AppButton
                    label={item.is_verified ? 'Remove verification' : 'Verify unit claim'}
                    variant={item.is_verified ? 'secondary' : 'primary'}
                    loading={busy}
                    disabled={Boolean(busyUserId) && !busy}
                    onPress={() => setPendingChange({ member: item, verified: !item.is_verified })}
                  />
                )}
              </SurfaceCard>
            );
          }}
        />
      )}

      <ConfirmActionModal
        visible={Boolean(pendingChange)}
        title={pendingChange?.verified ? 'Verify unit claim?' : 'Remove verification?'}
        message={pendingChange?.verified
          ? `Confirm that ${pendingChange.member.display_name}'s building and unit claim matches appropriate society records or your reliable knowledge.`
          : `${pendingChange?.member.display_name ?? 'This resident'} will lose the community-confirmed badge. Their approved membership will not change.`}
        confirmLabel={pendingChange?.verified ? 'Verify claim' : 'Remove verification'}
        destructive={pendingChange?.verified === false}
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
  claimBox: { borderRadius: 14, padding: 13, gap: 9 },
  claimRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
});
