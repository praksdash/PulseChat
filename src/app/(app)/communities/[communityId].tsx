import { getMyCommunityGeneralConversation } from '@/services/community-discussion-service';
import { router, useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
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
  getMyCommunityIdentity,
  getMyCommunityProfile,
  rotateCommunityJoinCode,
} from '@/services/community-service';
import { subscribeToCommunityIdentityVerificationEvents, subscribeToCommunityMembershipEvents } from '@/services/community-membership-events';
import { getAuthenticatedRequestError } from '@/services/network-error-service';
import { useAppTheme } from '@/theme';
import type { CommunityProfile, MyCommunityIdentity, ResidentRelationship } from '@/types/community';

function roleLabel(role: CommunityProfile['my_role']) {
  if (role === 'owner') return 'Community owner';
  if (role === 'admin') return 'Community administrator';
  return 'Approved member';
}

function relationshipLabel(relationship: ResidentRelationship | null) {
  if (relationship === 'owner') return 'Owner';
  if (relationship === 'tenant') return 'Tenant';
  if (relationship === 'family_member') return 'Family member';
  if (relationship === 'other') return 'Other';
  return 'Not supplied';
}

export default function CommunityProfileScreen() {
  const theme = useAppTheme();
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [openingGeneral, setOpeningGeneral] = useState(false);
  const generalBusy = useRef(false);
  const profileSequence = useRef(0);
  const generalSequence = useRef(0);
  useEffect(() => () => { generalSequence.current += 1; }, []);
  const { communityId } = useLocalSearchParams<{ communityId?: string }>();
  const [community, setCommunity] = useState<CommunityProfile | null>(null);
  const [myIdentity, setMyIdentity] = useState<MyCommunityIdentity | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [joinCode, setJoinCode] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [isGeneratingCode, setIsGeneratingCode] = useState(false);
  const [showCodeConfirmation, setShowCodeConfirmation] = useState(false);

  const loadProfile = useCallback(async () => {
    const request = ++profileSequence.current;
    if (!communityId) {
      setError('This community link is invalid.');
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const [profile, identity] = await Promise.all([
        getMyCommunityProfile(communityId),
        getMyCommunityIdentity(communityId),
      ]);
      if (request !== profileSequence.current) return;
      if (!profile) setError('This community is unavailable or you are not an approved member.');
      setCommunity(profile);
      setMyIdentity(identity);
    } catch (loadError) {
      if (request !== profileSequence.current) return;
      setError(getAuthenticatedRequestError(
        loadError,
        'Unable to load this community right now.',
      ));
      setCommunity(null);
      setMyIdentity(null);
    } finally {
      if (request === profileSequence.current) setIsLoading(false);
    }
  }, [communityId]);

  useFocusEffect(useCallback(() => {
    setOpeningGeneral(false); generalBusy.current = false;
    void loadProfile();
    return () => { profileSequence.current += 1; generalSequence.current += 1; generalBusy.current = false; };
  }, [loadProfile]));

  useEffect(() => subscribeToCommunityIdentityVerificationEvents((event) => {
    if (event.communityId !== communityId) return;
    void getMyCommunityIdentity(event.communityId)
      .then(setMyIdentity)
      .catch((identityError) => {
        console.warn('Unable to refresh community identity verification:', identityError);
      });
  }), [communityId]);

  useEffect(() => subscribeToCommunityMembershipEvents((event) => {
    if (event.communityId !== communityId) return;
    generalSequence.current += 1; profileSequence.current += 1;
    setOpeningGeneral(false); generalBusy.current = false;
    if (event.status === 'approved') void loadProfile();
    else { setCommunity(null); setMyIdentity(null); setIsLoading(false); setError('Approved community membership is required.'); }
  }), [communityId, loadProfile]);

  const openGeneral = async () => {
    if (!communityId || generalBusy.current) return;
    generalBusy.current = true; setOpeningGeneral(true); setGeneralError(null);
    const sequence = ++generalSequence.current;
    try {
      const discussion = await getMyCommunityGeneralConversation(communityId);
      if (sequence !== generalSequence.current) return;
      router.push({ pathname: '/chat/[conversationId]', params: { conversationId: discussion.conversation_id, name: discussion.display_name } });
    } catch (cause) {
      if (sequence === generalSequence.current) setGeneralError(getAuthenticatedRequestError(cause, 'Connect to the internet and try opening General again.'));
    } finally {
      if (sequence === generalSequence.current) { generalBusy.current = false; setOpeningGeneral(false); }
    }
  };

  const generateJoinCode = async () => {
    if (!communityId || isGeneratingCode) return;
    setShowCodeConfirmation(false);
    setCodeError(null);
    setIsGeneratingCode(true);
    try {
      setJoinCode(await rotateCommunityJoinCode(communityId));
    } catch (generateError) {
      setCodeError(generateError instanceof Error
        ? generateError.message
        : 'PulseChat could not generate a join code. Please try again.');
    } finally {
      setIsGeneratingCode(false);
    }
  };

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={[styles.safeArea, { backgroundColor: theme.colors.background }]}>
      <View style={styles.topBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back to communities"
          onPress={() => router.canGoBack() ? router.back() : router.replace('/communities')}
          style={styles.roundButton}>
          <AppIcon
            name={{ ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' }}
            size={24}
            color={theme.colors.text}
          />
        </Pressable>
        <View style={styles.headerCopy}>
          <AppText accessibilityRole="header" variant="heading">Community profile</AppText>
          <AppText variant="caption" tone="secondary">Approved members only</AppText>
        </View>
      </View>

      {isLoading ? (
        <View style={styles.centerState}>
          <ActivityIndicator
            accessibilityLabel="Loading community profile"
            accessibilityRole="progressbar"
            color={theme.colors.primary}
            size="large"
          />
        </View>
      ) : !community ? (
        <View style={styles.centerState}>
          <EmptyState
            icon={{ ios: 'lock.shield', android: 'shield', web: 'shield' }}
            title="Community unavailable"
            description={error || 'You cannot open this community.'}
          />
          <View style={styles.actionWidth}>
            <AppButton label="Try again" variant="secondary" onPress={() => void loadProfile()} />
          </View>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <SurfaceCard style={styles.identityCard}>
            <Avatar name={community.name} size={88} />
            <AppText variant="title" style={styles.centerText}>{community.name}</AppText>
            {community.location_label ? (
              <View style={styles.inlineRow}>
                <AppIcon
                  name={{ ios: 'mappin.and.ellipse', android: 'location_on', web: 'location_on' }}
                  size={18}
                  color={theme.colors.textSecondary}
                />
                <AppText variant="caption" tone="secondary">{community.location_label}</AppText>
              </View>
            ) : null}
            <View style={[styles.roleBadge, { backgroundColor: theme.colors.primarySoft }]}>
              <AppText variant="captionStrong" tone="primary">{roleLabel(community.my_role)}</AppText>
            </View>
          </SurfaceCard>

          <SurfaceCard style={styles.adminCard}>
            <AppText variant="heading">General discussion</AppText>
            <AppText variant="caption" tone="secondary">Chat with approved members of your community.</AppText>
            <AppButton label="Open General" loading={openingGeneral} onPress={() => void openGeneral()} />
            {generalError ? <View accessibilityRole="alert"><AppText tone="danger">{generalError}</AppText></View> : null}
          </SurfaceCard>

          <SurfaceCard style={styles.adminCard}>
            <View style={styles.detailRow}>
              <View style={[styles.codeIcon, { backgroundColor: theme.colors.primarySoft }]}>
                <AppIcon
                  name={{ ios: 'megaphone.fill', android: 'campaign', web: 'campaign' }}
                  size={23}
                  color={theme.colors.primary}
                />
              </View>
              <View style={styles.detailCopy}>
                <AppText variant="bodyStrong">Official announcements</AppText>
                <AppText variant="caption" tone="secondary">
                  Read organised updates shared with approved community members.
                </AppText>
              </View>
            </View>
            <AppButton
              label="Open announcements"
              onPress={() => router.push({
                pathname: '/communities/[communityId]/announcements',
                params: { communityId: community.community_id },
              })}
            />
          </SurfaceCard>

          <SurfaceCard style={styles.detailsCard}>
            <View style={styles.detailRow}>
              <AppIcon
                name={{ ios: 'person.3.fill', android: 'groups', web: 'groups' }}
                size={22}
                color={theme.colors.primary}
              />
              <View style={styles.detailCopy}>
                <AppText variant="bodyStrong">Approved members</AppText>
                <AppText variant="caption" tone="secondary">
                  {community.approved_member_count} member{community.approved_member_count === 1 ? '' : 's'}
                </AppText>
              </View>
            </View>
            <View style={[styles.divider, { backgroundColor: theme.colors.divider }]} />
            <View style={styles.detailRow}>
              <AppIcon
                name={{ ios: 'text.alignleft', android: 'description', web: 'description' }}
                size={22}
                color={theme.colors.primary}
              />
              <View style={styles.detailCopy}>
                <AppText variant="bodyStrong">About</AppText>
                <AppText variant="caption" tone="secondary">
                  {community.description || 'No community description has been added.'}
                </AppText>
              </View>
            </View>
          </SurfaceCard>



          <SurfaceCard style={styles.adminCard}>
            <View style={styles.detailRow}>
              <View style={[styles.codeIcon, { backgroundColor: theme.colors.primarySoft }]}>
                <AppIcon
                  name={{ ios: 'wrench.and.screwdriver.fill', android: 'construction', web: 'construction' }}
                  size={23}
                  color={theme.colors.primary}
                />
              </View>
              <View style={styles.detailCopy}>
                <AppText variant="bodyStrong">Requests & complaints</AppText>
                <AppText variant="caption" tone="secondary">
                  Submit a private issue. Residents see their own items; administrators see the community inbox.
                </AppText>
              </View>
            </View>
            <AppButton
              label="Open requests and complaints"
              variant="secondary"
              onPress={() => router.push({
                pathname: '/communities/[communityId]/service-requests',
                params: { communityId: community.community_id },
              })}
            />
          </SurfaceCard>

          <SurfaceCard style={styles.adminCard}>
            <View style={styles.detailRow}>
              <View style={[styles.codeIcon, { backgroundColor: theme.colors.primarySoft }]}>
                <AppIcon
                  name={{ ios: 'chart.bar.fill', android: 'poll', web: 'poll' }}
                  size={23}
                  color={theme.colors.primary}
                />
              </View>
              <View style={styles.detailCopy}>
                <AppText variant="bodyStrong">Community polls</AppText>
                <AppText variant="caption" tone="secondary">
                  Vote once in administrator-created polls and see aggregate community results.
                </AppText>
              </View>
            </View>
            <AppButton
              label="Open community polls"
              variant="secondary"
              onPress={() => router.push({
                pathname: '/communities/[communityId]/polls',
                params: { communityId: community.community_id },
              } as unknown as Href)}
            />
          </SurfaceCard>

          <SurfaceCard style={styles.adminCard}>
            <View style={styles.detailRow}>
              <View style={[styles.codeIcon, { backgroundColor: theme.colors.primarySoft }]}>
                <AppIcon
                  name={{ ios: 'calendar', android: 'event', web: 'event' }}
                  size={23}
                  color={theme.colors.primary}
                />
              </View>
              <View style={styles.detailCopy}>
                <AppText variant="bodyStrong">Community events</AppText>
                <AppText variant="caption" tone="secondary">
                  Keep approved members informed about upcoming society activities.
                </AppText>
              </View>
            </View>
            <AppButton
              label="Open community events"
              variant="secondary"
              onPress={() => router.push({
                pathname: '/communities/[communityId]/events',
                params: { communityId: community.community_id },
              } as unknown as Href)}
            />
          </SurfaceCard>

          <SurfaceCard style={[styles.adminCard, { borderColor: theme.colors.danger }]}>
            <View style={styles.detailRow}>
              <View style={[styles.codeIcon, { borderColor: theme.colors.danger, borderWidth: 1 }]}>
                <AppIcon
                  name={{ ios: 'exclamationmark.triangle.fill', android: 'warning', web: 'warning' }}
                  size={23}
                  color={theme.colors.danger}
                />
              </View>
              <View style={styles.detailCopy}>
                <AppText variant="bodyStrong">Emergency alerts</AppText>
                <AppText variant="caption" tone="secondary">
                  Read urgent society instructions. Administrators can publish 24-hour in-app alerts.
                </AppText>
              </View>
            </View>
            <AppButton
              label="Open emergency alerts"
              variant="secondary"
              onPress={() => router.push({
                pathname: '/communities/[communityId]/emergency-alerts',
                params: { communityId: community.community_id },
              } as unknown as Href)}
            />
          </SurfaceCard>

          <SurfaceCard style={styles.adminCard}>
            <View style={styles.detailRow}>
              <View style={[styles.codeIcon, { backgroundColor: theme.colors.primarySoft }]}>
                <AppIcon
                  name={{ ios: 'doc.text.fill', android: 'folder', web: 'folder' }}
                  size={23}
                  color={theme.colors.primary}
                />
              </View>
              <View style={styles.detailCopy}>
                <AppText variant="bodyStrong">Community documents</AppText>
                <AppText variant="caption" tone="secondary">
                  Open private PDF notices and records shared by community administrators.
                </AppText>
              </View>
            </View>
            <AppButton
              label="Open community documents"
              variant="secondary"
              onPress={() => router.push({
                pathname: '/communities/[communityId]/documents',
                params: { communityId: community.community_id },
              } as unknown as Href)}
            />
          </SurfaceCard>

          {myIdentity ? (
            <SurfaceCard style={styles.identityStatusCard}>
              <View style={styles.detailRow}>
                <View style={[
                  styles.codeIcon,
                  { backgroundColor: myIdentity.is_verified ? theme.colors.primarySoft : theme.colors.surfaceMuted },
                ]}>
                  <AppIcon
                    name={{ ios: 'checkmark.shield.fill', android: 'verified_user', web: 'verified_user' }}
                    size={23}
                    color={myIdentity.is_verified ? theme.colors.primary : theme.colors.textSecondary}
                  />
                </View>
                <View style={styles.detailCopy}>
                  <AppText variant="bodyStrong">
                    {myIdentity.is_verified ? 'Community-verified resident' : 'Unit identity not verified'}
                  </AppText>
                  <AppText variant="caption" tone="secondary">
                    {myIdentity.building_label} · {myIdentity.unit_label} · {relationshipLabel(myIdentity.resident_relationship)}
                  </AppText>
                  <AppText variant="micro" tone="tertiary">
                    This badge confirms only that this community checked your submitted unit claim.
                  </AppText>
                </View>
              </View>
            </SurfaceCard>
          ) : null}

          {community.my_role === 'owner' || community.my_role === 'admin' ? (
            <SurfaceCard style={styles.adminCard}>
              <View style={styles.detailRow}>
                <View style={[styles.codeIcon, { backgroundColor: theme.colors.primarySoft }]}>
                  <AppIcon
                    name={{ ios: 'person.crop.circle.badge.checkmark', android: 'how_to_reg', web: 'how_to_reg' }}
                    size={23}
                    color={theme.colors.primary}
                  />
                </View>
                <View style={styles.detailCopy}>
                  <AppText variant="bodyStrong">Membership requests</AppText>
                  <AppText variant="caption" tone="secondary">
                    Review building and unit claims before granting community access.
                  </AppText>
                </View>
              </View>
              <AppButton
                label="Review membership requests"
                onPress={() => router.push({
                  pathname: '/communities/[communityId]/requests',
                  params: { communityId: community.community_id },
                })}
              />
            </SurfaceCard>
          ) : null}

          {community.my_role === 'owner' || community.my_role === 'admin' ? (
            <SurfaceCard style={styles.adminCard}>
              <View style={styles.detailRow}>
                <View style={[styles.codeIcon, { backgroundColor: theme.colors.primarySoft }]}>
                  <AppIcon
                    name={{ ios: 'person.crop.circle.badge.xmark', android: 'person_off', web: 'person_off' }}
                    size={23}
                    color={theme.colors.primary}
                  />
                </View>
                <View style={styles.detailCopy}>
                  <AppText variant="bodyStrong">Member access</AppText>
                  <AppText variant="caption" tone="secondary">
                    Suspend or restore ordinary members without deleting their membership record.
                  </AppText>
                </View>
              </View>
              <AppButton
                label="Manage member access"
                variant="secondary"
                onPress={() => router.push({
                  pathname: '/communities/[communityId]/members',
                  params: { communityId: community.community_id },
                } as unknown as Href)}
              />
            </SurfaceCard>
          ) : null}

          {community.my_role === 'owner' || community.my_role === 'admin' ? (
            <SurfaceCard style={styles.adminCard}>
              <View style={styles.detailRow}>
                <View style={[styles.codeIcon, { backgroundColor: theme.colors.primarySoft }]}>
                  <AppIcon
                    name={{ ios: 'checkmark.seal.fill', android: 'verified', web: 'verified' }}
                    size={23}
                    color={theme.colors.primary}
                  />
                </View>
                <View style={styles.detailCopy}>
                  <AppText variant="bodyStrong">Resident verification</AppText>
                  <AppText variant="caption" tone="secondary">
                    Confirm approved member building and unit claims after an offline society-record check.
                  </AppText>
                </View>
              </View>
              <AppButton
                label="Review resident verification"
                variant="secondary"
                onPress={() => router.push({
                  pathname: '/communities/[communityId]/verification',
                  params: { communityId: community.community_id },
                })}
              />
            </SurfaceCard>
          ) : null}

          {community.my_role === 'owner' || community.my_role === 'admin' ? (
            <SurfaceCard style={styles.codeCard}>
              <View style={styles.detailRow}>
                <View style={[styles.codeIcon, { backgroundColor: theme.colors.primarySoft }]}>
                  <AppIcon
                    name={{ ios: 'key.fill', android: 'key', web: 'key' }}
                    size={22}
                    color={theme.colors.primary}
                  />
                </View>
                <View style={styles.detailCopy}>
                  <AppText variant="bodyStrong">Resident join code</AppText>
                  <AppText variant="caption" tone="secondary">
                    Generate a code and share it only with residents you expect. A new code immediately replaces the old one.
                  </AppText>
                </View>
              </View>

              {joinCode ? (
                <View
                  accessibilityLiveRegion="polite"
                  style={[styles.codeValue, { backgroundColor: theme.colors.surfaceMuted }]}>
                  <AppText variant="micro" tone="secondary">Shown only until you leave this screen</AppText>
                  <AppText selectable variant="title" tone="primary" style={styles.codeText}>
                    {joinCode}
                  </AppText>
                  <AppText variant="micro" tone="tertiary">Press and hold the code to copy it.</AppText>
                </View>
              ) : null}
              {codeError ? (
                <AppText accessibilityRole="alert" accessibilityLiveRegion="assertive" variant="caption" tone="danger">
                  {codeError}
                </AppText>
              ) : null}
              <AppButton
                label={joinCode ? 'Replace join code' : 'Generate join code'}
                variant="secondary"
                loading={isGeneratingCode}
                onPress={() => setShowCodeConfirmation(true)}
              />
            </SurfaceCard>
          ) : null}

          <SurfaceCard style={styles.nextCard}>
            <AppIcon
              name={{ ios: 'lock.fill', android: 'lock', web: 'lock' }}
              size={22}
              color={theme.colors.primary}
            />
            <View style={styles.detailCopy}>
              <AppText variant="bodyStrong">Private by default</AppText>
              <AppText variant="caption" tone="secondary">
                Administrators see only the minimum resident claim needed for review. Phone numbers and login emails remain hidden.
              </AppText>
            </View>
          </SurfaceCard>
        </ScrollView>
      )}
      <ConfirmActionModal
        visible={showCodeConfirmation}
        title={joinCode ? 'Replace join code?' : 'Generate join code?'}
        message={joinCode
          ? 'The existing code will stop working immediately. Members with an already-pending request are not affected.'
          : 'The code will be shown once on this screen. Share it only with expected residents.'}
        confirmLabel={joinCode ? 'Replace code' : 'Generate code'}
        loading={isGeneratingCode}
        onConfirm={() => void generateJoinCode()}
        onCancel={() => setShowCodeConfirmation(false)}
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
  content: { padding: 18, paddingBottom: 36, gap: 16 },
  identityCard: { padding: 22, alignItems: 'center', gap: 10 },
  centerText: { textAlign: 'center' },
  inlineRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  roleBadge: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  detailsCard: { padding: 16, gap: 14 },
  identityStatusCard: { padding: 16, gap: 14 },
  adminCard: { padding: 16, gap: 14 },
  codeCard: { padding: 16, gap: 14 },
  codeIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  codeValue: { borderRadius: 16, padding: 16, alignItems: 'center', gap: 5 },
  codeText: { letterSpacing: 1.2, textAlign: 'center' },
  detailRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 13 },
  detailCopy: { flex: 1, gap: 3 },
  divider: { height: StyleSheet.hairlineWidth },
  nextCard: { padding: 16, flexDirection: 'row', alignItems: 'flex-start', gap: 13 },
});
