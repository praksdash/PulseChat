import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton, AppIcon, AppText, Avatar, EmptyState, SurfaceCard } from '@/components/ui';
import { getAuthenticatedRequestError } from '@/services/network-error-service';
import { subscribeToCommunityMembershipEvents } from '@/services/community-membership-events';
import { listMyCommunities, listMyCommunityRequests } from '@/services/community-service';
import { useAppTheme } from '@/theme';
import type { CommunityMembershipRequest, CommunityProfile } from '@/types/community';

function roleLabel(role: CommunityProfile['my_role']) {
  if (role === 'owner') return 'Owner';
  if (role === 'admin') return 'Administrator';
  return 'Member';
}

export default function CommunitiesScreen() {
  const theme = useAppTheme();
  const [communities, setCommunities] = useState<CommunityProfile[]>([]);
  const [requests, setRequests] = useState<CommunityMembershipRequest[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadCommunities = useCallback(async (refresh = false) => {
    if (refresh) setIsRefreshing(true);
    else setIsLoading(true);
    setError(null);
    try {
      const [approvedCommunities, membershipRequests] = await Promise.all([
        listMyCommunities(),
        listMyCommunityRequests(),
      ]);
      setCommunities(approvedCommunities);
      setRequests(membershipRequests);
    } catch (loadError) {
      setError(getAuthenticatedRequestError(
        loadError,
        'Unable to load your communities right now.',
      ));
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => {
    void loadCommunities();
  }, [loadCommunities]));

  useEffect(() => subscribeToCommunityMembershipEvents(() => {
    void loadCommunities(true);
  }), [loadCommunities]);

  const openCommunity = useCallback((community: CommunityProfile) => {
    router.push({
      pathname: '/communities/[communityId]',
      params: { communityId: community.community_id },
    });
  }, []);

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={[styles.safeArea, { backgroundColor: theme.colors.background }]}>
      <View style={styles.topBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back to profile"
          onPress={() => router.canGoBack() ? router.back() : router.replace('/profile')}
          style={styles.roundButton}>
          <AppIcon
            name={{ ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' }}
            size={24}
            color={theme.colors.text}
          />
        </Pressable>
        <View style={styles.headerCopy}>
          <AppText accessibilityRole="header" variant="heading">Communities</AppText>
          <AppText variant="caption" tone="secondary">Approved spaces and requests</AppText>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Join community with code"
          onPress={() => router.push('/communities/join')}
          style={({ pressed }) => [
            styles.roundButton,
            { backgroundColor: pressed ? theme.colors.surfaceMuted : theme.colors.primarySoft },
          ]}>
          <AppIcon
            name={{ ios: 'key.fill', android: 'key', web: 'key' }}
            size={22}
            color={theme.colors.primary}
          />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Create community"
          onPress={() => router.push('/communities/new')}
          style={({ pressed }) => [
            styles.roundButton,
            { backgroundColor: pressed ? theme.colors.surfaceMuted : theme.colors.primarySoft },
          ]}>
          <AppIcon
            name={{ ios: 'plus', android: 'add', web: 'add' }}
            size={24}
            color={theme.colors.primary}
          />
        </Pressable>
      </View>

      {isLoading && communities.length === 0 && requests.length === 0 ? (
        <View style={styles.centerState}>
          <ActivityIndicator
            accessibilityLabel="Loading communities"
            accessibilityRole="progressbar"
            color={theme.colors.primary}
            size="large"
          />
          <AppText variant="caption" tone="secondary">Loading communities…</AppText>
        </View>
      ) : error && communities.length === 0 && requests.length === 0 ? (
        <View style={styles.centerState}>
          <EmptyState
            icon={{ ios: 'wifi.exclamationmark', android: 'wifi_off', web: 'wifi_off' }}
            title="Communities unavailable"
            description={error}
          />
          <View style={styles.actionWidth}>
            <AppButton label="Try again" variant="secondary" onPress={() => void loadCommunities()} />
          </View>
        </View>
      ) : (
        <FlatList
          data={communities}
          keyExtractor={(item) => item.community_id}
          refreshControl={(
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={() => void loadCommunities(true)}
              tintColor={theme.colors.primary}
            />
          )}
          contentContainerStyle={communities.length || requests.length ? styles.listContent : styles.emptyContent}
          ListHeaderComponent={(
            <View style={styles.headerSections}>
              {error ? (
                <View
                  accessibilityLiveRegion="polite"
                  accessibilityRole="alert"
                  style={[styles.inlineError, { backgroundColor: theme.colors.surfaceMuted }]}>
                  <AppText variant="caption" tone="danger">{error}</AppText>
                </View>
              ) : null}
              {requests.length ? (
                <View style={styles.requestSection}>
                  <AppText accessibilityRole="header" variant="subheading">Membership requests</AppText>
                  {requests.map((request) => (
                    <SurfaceCard key={request.community_id} style={styles.requestCard}>
                      <View style={[styles.requestIcon, { backgroundColor: theme.colors.primarySoft }]}>
                        <AppIcon
                          name={{
                            ios: request.request_status === 'pending' ? 'clock.fill' : 'xmark.circle.fill',
                            android: request.request_status === 'pending' ? 'schedule' : 'cancel',
                            web: request.request_status === 'pending' ? 'schedule' : 'cancel',
                          }}
                          size={22}
                          color={request.request_status === 'pending'
                            ? theme.colors.primary
                            : theme.colors.danger}
                        />
                      </View>
                      <View style={styles.communityCopy}>
                        <AppText variant="bodyStrong" numberOfLines={1}>{request.community_name}</AppText>
                        <AppText variant="caption" tone="secondary" numberOfLines={1}>
                          {request.building_label} · {request.unit_label}
                        </AppText>
                        <AppText
                          variant="micro"
                          tone={request.request_status === 'pending' ? 'primary' : 'danger'}>
                          {request.request_status === 'pending' ? 'Awaiting administrator review' : 'Request not approved'}
                        </AppText>
                      </View>
                    </SurfaceCard>
                  ))}
                </View>
              ) : null}
              {communities.length ? (
                <AppText accessibilityRole="header" variant="subheading">Approved communities</AppText>
              ) : null}
            </View>
          )}
          ListEmptyComponent={(
            <View style={styles.emptyState}>
              <EmptyState
                icon={{ ios: 'building.2', android: 'apartment', web: 'apartment' }}
                title="No communities yet"
                description="Create a society space or request membership using a code from its administrator."
              />
              <View style={styles.actionWidth}>
                <AppButton
                  label="Create community"
                  icon={{ ios: 'plus', android: 'add', web: 'add' }}
                  onPress={() => router.push('/communities/new')}
                />
                <AppButton
                  label="Join with code"
                  variant="secondary"
                  icon={{ ios: 'key.fill', android: 'key', web: 'key' }}
                  onPress={() => router.push('/communities/join')}
                />
              </View>
            </View>
          )}
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${item.name}, ${roleLabel(item.my_role)}, ${item.approved_member_count} approved members`}
              accessibilityHint="Opens community profile"
              onPress={() => openCommunity(item)}>
              {({ pressed }) => (
                <SurfaceCard style={[
                  styles.communityCard,
                  pressed && { backgroundColor: theme.colors.surfaceMuted },
                ]}>
                  <Avatar name={item.name} size={56} />
                  <View style={styles.communityCopy}>
                    <AppText variant="bodyStrong" numberOfLines={1}>{item.name}</AppText>
                    <AppText variant="caption" tone="secondary" numberOfLines={1}>
                      {item.location_label || 'Location not added'}
                    </AppText>
                    <AppText variant="micro" tone="primary">
                      {roleLabel(item.my_role)} · {item.approved_member_count} approved member{item.approved_member_count === 1 ? '' : 's'}
                    </AppText>
                  </View>
                  <AppIcon
                    name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }}
                    size={20}
                    color={theme.colors.textTertiary}
                  />
                </SurfaceCard>
              )}
            </Pressable>
          )}
        />
      )}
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
    borderRadius: 15,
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
  actionWidth: { width: '100%', maxWidth: 300, gap: 10 },
  listContent: { padding: 16, paddingBottom: 34, gap: 12 },
  emptyContent: { flexGrow: 1 },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 22,
    paddingHorizontal: 22,
    paddingBottom: 70,
  },
  inlineError: { borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9 },
  headerSections: { gap: 12 },
  requestSection: { gap: 10 },
  requestCard: {
    minHeight: 82,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
  },
  requestIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  communityCard: {
    minHeight: 88,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  communityCopy: { flex: 1, gap: 3 },
});
