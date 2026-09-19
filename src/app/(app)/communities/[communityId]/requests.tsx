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
  decideCommunityMembershipRequest,
  listPendingCommunityMembershipRequests,
} from '@/services/community-service';
import { getAuthenticatedRequestError } from '@/services/network-error-service';
import { getAvatarPublicUrl } from '@/services/profile-service';
import { useAppTheme } from '@/theme';
import type {
  CommunityMembershipDecision,
  PendingCommunityMembershipRequest,
  ResidentRelationship,
} from '@/types/community';

function relationshipLabel(relationship: ResidentRelationship | null) {
  if (relationship === 'owner') return 'Owner';
  if (relationship === 'tenant') return 'Tenant';
  if (relationship === 'family_member') return 'Family member';
  if (relationship === 'other') return 'Other';
  return 'Not supplied';
}

type PendingDecision = {
  request: PendingCommunityMembershipRequest;
  decision: CommunityMembershipDecision;
};

export default function CommunityMembershipRequestsScreen() {
  const theme = useAppTheme();
  const params = useLocalSearchParams<{ communityId?: string | string[] }>();
  const communityId = Array.isArray(params.communityId) ? params.communityId[0] : params.communityId;
  const [requests, setRequests] = useState<PendingCommunityMembershipRequest[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [pendingDecision, setPendingDecision] = useState<PendingDecision | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadRequests = useCallback(async (refresh = false) => {
    if (!communityId) {
      setError('This community link is invalid.');
      setIsLoading(false);
      return;
    }
    if (refresh) setIsRefreshing(true);
    else setIsLoading(true);
    setError(null);
    try {
      setRequests(await listPendingCommunityMembershipRequests(communityId));
    } catch (loadError) {
      setError(getAuthenticatedRequestError(
        loadError,
        'Unable to load membership requests right now.',
      ));
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [communityId]);

  useFocusEffect(useCallback(() => {
    void loadRequests();
  }, [loadRequests]));

  const decide = async () => {
    if (!communityId || !pendingDecision || busyUserId) return;
    const { request, decision } = pendingDecision;
    setPendingDecision(null);
    setBusyUserId(request.requester_user_id);
    setError(null);
    setNotice(null);
    try {
      await decideCommunityMembershipRequest({
        communityId,
        userId: request.requester_user_id,
        expectedVersion: request.membership_version,
        decision,
      });
      setRequests((current) => current.filter(
        (item) => item.requester_user_id !== request.requester_user_id,
      ));
      setNotice(decision === 'approve'
        ? `${request.display_name} is now an approved member.`
        : `${request.display_name}'s request was rejected.`);
    } catch (decisionError) {
      const message = decisionError instanceof Error
        ? decisionError.message
        : 'PulseChat could not save this decision. Please try again.';
      setError(message);
      if (message.includes('changed since it was loaded') || message.includes('no longer available')) {
        await loadRequests(true);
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
          <AppText accessibilityRole="header" variant="heading">Membership requests</AppText>
          <AppText variant="caption" tone="secondary">Review resident claims privately</AppText>
        </View>
      </View>

      {isLoading && requests.length === 0 ? (
        <View style={styles.centerState}>
          <ActivityIndicator
            accessibilityLabel="Loading membership requests"
            accessibilityRole="progressbar"
            color={theme.colors.primary}
            size="large"
          />
          <AppText variant="caption" tone="secondary">Loading requests…</AppText>
        </View>
      ) : error && requests.length === 0 ? (
        <View style={styles.centerState}>
          <EmptyState
            icon={{ ios: 'lock.shield', android: 'shield', web: 'shield' }}
            title="Requests unavailable"
            description={error}
          />
          <View style={styles.actionWidth}>
            <AppButton label="Try again" variant="secondary" onPress={() => void loadRequests()} />
          </View>
        </View>
      ) : (
        <FlatList
          data={requests}
          keyExtractor={(item) => item.requester_user_id}
          refreshControl={(
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={() => void loadRequests(true)}
              tintColor={theme.colors.primary}
            />
          )}
          contentContainerStyle={requests.length ? styles.listContent : styles.emptyContent}
          ListHeaderComponent={(
            <View style={styles.headerSections}>
              <SurfaceCard style={styles.guidanceCard}>
                <AppIcon
                  name={{ ios: 'checkmark.shield.fill', android: 'verified_user', web: 'verified_user' }}
                  size={24}
                  color={theme.colors.primary}
                />
                <View style={styles.guidanceCopy}>
                  <AppText variant="bodyStrong">Verify offline before approving</AppText>
                  <AppText variant="caption" tone="secondary">
                    Compare the claim with appropriate society records or personal knowledge. Do not request government-ID uploads in PulseChat.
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
                icon={{ ios: 'person.crop.circle.badge.checkmark', android: 'how_to_reg', web: 'how_to_reg' }}
                title="No pending requests"
                description="New resident requests will appear here for an owner or administrator to review."
              />
            </View>
          )}
          renderItem={({ item }) => {
            const busy = busyUserId === item.requester_user_id;
            return (
              <SurfaceCard style={styles.requestCard}>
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

                <View style={styles.actions}>
                  <View style={styles.actionCell}>
                    <AppButton
                      label="Reject"
                      variant="ghost"
                      disabled={Boolean(busyUserId)}
                      onPress={() => setPendingDecision({ request: item, decision: 'reject' })}
                    />
                  </View>
                  <View style={styles.actionCell}>
                    <AppButton
                      label="Approve"
                      loading={busy}
                      disabled={Boolean(busyUserId) && !busy}
                      onPress={() => setPendingDecision({ request: item, decision: 'approve' })}
                    />
                  </View>
                </View>
              </SurfaceCard>
            );
          }}
        />
      )}

      <ConfirmActionModal
        visible={Boolean(pendingDecision)}
        title={pendingDecision?.decision === 'approve' ? 'Approve resident?' : 'Reject request?'}
        message={pendingDecision?.decision === 'approve'
          ? `${pendingDecision.request.display_name} will immediately gain access to this community as a member.`
          : `${pendingDecision?.request.display_name ?? 'This resident'} will not gain community access. No private rejection note will be shared or stored.`}
        confirmLabel={pendingDecision?.decision === 'approve' ? 'Approve' : 'Reject'}
        destructive={pendingDecision?.decision === 'reject'}
        loading={Boolean(busyUserId)}
        onConfirm={() => void decide()}
        onCancel={() => setPendingDecision(null)}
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
  requestCard: { padding: 16, gap: 14 },
  identityRow: { flexDirection: 'row', alignItems: 'center', gap: 13 },
  identityCopy: { flex: 1, gap: 2 },
  claimBox: { borderRadius: 14, padding: 13, gap: 9 },
  claimRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  actions: { flexDirection: 'row', gap: 10 },
  actionCell: { flex: 1 },
});
