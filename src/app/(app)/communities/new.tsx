import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton, AppIcon, AppText, AppTextField, SurfaceCard } from '@/components/ui';
import { useConnectivity } from '@/hooks/use-connectivity';
import { createCommunity } from '@/services/community-service';
import { useAppTheme } from '@/theme';

export default function NewCommunityScreen() {
  const theme = useAppTheme();
  const { isOnline } = useConnectivity();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [locationLabel, setLocationLabel] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const normalizedName = name.trim();
  const canCreate = useMemo(() => (
    normalizedName.length >= 2
    && normalizedName.length <= 100
    && description.trim().length <= 500
    && locationLabel.trim().length <= 160
    && isOnline
    && !isCreating
  ), [description, isCreating, isOnline, locationLabel, normalizedName]);

  const submit = async () => {
    if (!canCreate) return;
    setError(null);
    setIsCreating(true);
    try {
      const communityId = await createCommunity({
        name,
        description,
        locationLabel,
      });
      router.replace({
        pathname: '/communities/[communityId]',
        params: { communityId },
      });
    } catch (createError) {
      setError(createError instanceof Error
        ? createError.message
        : 'PulseChat could not create this community. Please try again.');
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={[styles.safeArea, { backgroundColor: theme.colors.background }]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.keyboardView}>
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
            <AppText accessibilityRole="header" variant="heading">New community</AppText>
            <AppText variant="caption" tone="secondary">Create your society space</AppText>
          </View>
        </View>

        <ScrollView
          automaticallyAdjustKeyboardInsets
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.content}>
          <SurfaceCard style={styles.ownerCard}>
            <View style={[styles.iconCircle, { backgroundColor: theme.colors.primarySoft }]}>
              <AppIcon
                name={{ ios: 'building.2.fill', android: 'apartment', web: 'apartment' }}
                size={26}
                color={theme.colors.primary}
              />
            </View>
            <View style={styles.ownerCopy}>
              <AppText variant="bodyStrong">You will become the community owner</AppText>
              <AppText variant="caption" tone="secondary">
                Only approved members can view this profile. After creation, generate a private join code for expected residents.
              </AppText>
            </View>
          </SurfaceCard>

          <View style={styles.form}>
            <AppTextField
              label="Community name"
              value={name}
              onChangeText={setName}
              placeholder="Lake View Residency"
              autoCapitalize="words"
              autoCorrect={false}
              maxLength={100}
              returnKeyType="next"
              helperText={`${name.length}/100 characters`}
            />
            <AppTextField
              label="Area or city (optional)"
              value={locationLabel}
              onChangeText={setLocationLabel}
              placeholder="Bhubaneswar, Odisha"
              autoCapitalize="words"
              maxLength={160}
              returnKeyType="next"
              helperText={`${locationLabel.length}/160 characters. Do not enter a resident’s private address.`}
            />
            <AppTextField
              label="Description (optional)"
              value={description}
              onChangeText={setDescription}
              placeholder="A private space for residents and official society updates."
              autoCapitalize="sentences"
              maxLength={500}
              multiline
              numberOfLines={4}
              textAlignVertical="top"
              style={styles.descriptionInput}
              helperText={`${description.length}/500 characters`}
            />
          </View>

          {error ? (
            <AppText
              accessibilityLiveRegion="assertive"
              accessibilityRole="alert"
              variant="caption"
              tone="danger"
              style={styles.error}>
              {error}
            </AppText>
          ) : null}

          {!isOnline ? (
            <AppText accessibilityLiveRegion="polite" variant="caption" tone="secondary" style={styles.error}>
              Connect to the internet before creating a community.
            </AppText>
          ) : null}

          <AppButton
            label="Create community"
            icon={{ ios: 'plus', android: 'add', web: 'add' }}
            loading={isCreating}
            disabled={!canCreate}
            onPress={() => void submit()}
          />
          <AppText variant="micro" tone="tertiary" style={styles.privacyNote}>
            PulseChat does not ask for resident phone numbers or government IDs when creating a community.
          </AppText>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  keyboardView: { flex: 1 },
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
  content: { padding: 18, paddingBottom: 36, gap: 20 },
  ownerCard: { padding: 16, flexDirection: 'row', alignItems: 'flex-start', gap: 13 },
  iconCircle: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ownerCopy: { flex: 1, gap: 4 },
  form: { gap: 16 },
  descriptionInput: { minHeight: 96, paddingVertical: 12 },
  error: { textAlign: 'center' },
  privacyNote: { textAlign: 'center', paddingHorizontal: 16 },
});
