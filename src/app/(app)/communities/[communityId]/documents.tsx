import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  AppButton,
  AppIcon,
  AppText,
  AppTextField,
  EmptyState,
  SurfaceCard,
} from '@/components/ui';
import { useAuth } from '@/hooks/use-auth';
import { subscribeToCommunityDocumentCreatedEvents } from '@/services/community-document-events';
import {
  chooseCommunityPdf,
  listCommunityDocuments,
  openCommunityDocument,
  uploadCommunityDocument,
} from '@/services/community-document-service';
import { getMyCommunityProfile } from '@/services/community-service';
import { getAuthenticatedRequestError } from '@/services/network-error-service';
import { useAppTheme } from '@/theme';
import type {
  CommunityDocument,
  CommunityProfile,
  PendingCommunityDocument,
} from '@/types/community';

const PAGE_SIZE = 20;
const dateFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Upload time unavailable' : dateFormatter.format(date);
}

function formatBytes(value: number) {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${Math.max(1, Math.round(value / 1024))} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

function defaultTitle(fileName: string) {
  return fileName.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim().slice(0, 120);
}

export default function CommunityDocumentsScreen() {
  const theme = useAppTheme();
  const { user } = useAuth();
  const params = useLocalSearchParams<{ communityId?: string | string[] }>();
  const communityId = Array.isArray(params.communityId) ? params.communityId[0] : params.communityId;
  const [community, setCommunity] = useState<CommunityProfile | null>(null);
  const [documents, setDocuments] = useState<CommunityDocument[]>([]);
  const [selectedDocument, setSelectedDocument] = useState<PendingCommunityDocument | null>(null);
  const [title, setTitle] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isPicking, setIsPicking] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [openingDocumentId, setOpeningDocumentId] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const isAdministrator = community?.my_role === 'owner' || community?.my_role === 'admin';
  const validDraft = Boolean(
    selectedDocument
    && title.trim().length >= 2
    && title.trim().length <= 120,
  );

  const loadDocuments = useCallback(async (refresh = false) => {
    if (!communityId) {
      setError('This community link is invalid.');
      setIsLoading(false);
      return;
    }
    if (refresh) setIsRefreshing(true);
    else setIsLoading(true);
    setError(null);
    try {
      const [profile, nextDocuments] = await Promise.all([
        getMyCommunityProfile(communityId),
        listCommunityDocuments(communityId, undefined, PAGE_SIZE),
      ]);
      if (!profile) throw new Error('This community is unavailable or you are not an approved member.');
      setCommunity(profile);
      setDocuments(nextDocuments);
      setHasMore(nextDocuments.length === PAGE_SIZE);
    } catch (loadError) {
      setError(getAuthenticatedRequestError(loadError, 'Unable to load community documents right now.'));
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [communityId]);

  useFocusEffect(useCallback(() => {
    void loadDocuments();
  }, [loadDocuments]));

  useEffect(() => subscribeToCommunityDocumentCreatedEvents((event) => {
    if (event.communityId !== communityId) return;
    void loadDocuments(true);
  }), [communityId, loadDocuments]);

  const pickDocument = async () => {
    if (isPicking || isUploading) return;
    setIsPicking(true);
    setUploadError(null);
    setNotice(null);
    try {
      const selected = await chooseCommunityPdf();
      if (!selected) return;
      setSelectedDocument(selected);
      setTitle((current) => current.trim() || defaultTitle(selected.fileName));
    } catch (pickError) {
      setUploadError(pickError instanceof Error ? pickError.message : 'Unable to select this PDF.');
    } finally {
      setIsPicking(false);
    }
  };

  const uploadDocument = async () => {
    if (!communityId || !user?.id || !isAdministrator || !selectedDocument || !validDraft || isUploading) return;
    setIsUploading(true);
    setUploadError(null);
    setNotice(null);
    try {
      await uploadCommunityDocument({
        communityId,
        userId: user.id,
        title,
        document: selectedDocument,
      });
      setSelectedDocument(null);
      setTitle('');
      setNotice('PDF added to the private community library.');
      await loadDocuments(true);
    } catch (uploadFailure) {
      setUploadError(uploadFailure instanceof Error
        ? uploadFailure.message
        : 'PulseChat could not upload this PDF. Please try again.');
    } finally {
      setIsUploading(false);
    }
  };

  const openDocument = async (document: CommunityDocument) => {
    if (openingDocumentId) return;
    setOpeningDocumentId(document.document_id);
    setError(null);
    try {
      await openCommunityDocument(document.storage_path);
    } catch (openError) {
      setError(getAuthenticatedRequestError(openError, 'Unable to open this private PDF right now.'));
    } finally {
      setOpeningDocumentId(null);
    }
  };

  const loadMore = async () => {
    if (!communityId || isLoadingMore || !hasMore || documents.length === 0) return;
    setIsLoadingMore(true);
    setError(null);
    try {
      const older = await listCommunityDocuments(
        communityId,
        documents[documents.length - 1],
        PAGE_SIZE,
      );
      setDocuments((current) => {
        const existing = new Set(current.map((document) => document.document_id));
        return [...current, ...older.filter((document) => !existing.has(document.document_id))];
      });
      setHasMore(older.length === PAGE_SIZE);
    } catch (loadError) {
      setError(getAuthenticatedRequestError(loadError, 'Unable to load more documents.'));
    } finally {
      setIsLoadingMore(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'bottom']} style={[styles.safeArea, { backgroundColor: theme.colors.background }]}>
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
          <AppText accessibilityRole="header" variant="heading">Community documents</AppText>
          <AppText variant="caption" tone="secondary" numberOfLines={1}>
            {community?.name ?? 'Approved members only'}
          </AppText>
        </View>
      </View>

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        {isLoading && documents.length === 0 ? (
          <View style={styles.centerState}>
            <ActivityIndicator
              accessibilityLabel="Loading community documents"
              accessibilityRole="progressbar"
              color={theme.colors.primary}
              size="large"
            />
            <AppText variant="caption" tone="secondary">Loading documents…</AppText>
          </View>
        ) : error && documents.length === 0 && !community ? (
          <View style={styles.centerState}>
            <EmptyState
              icon={{ ios: 'lock.shield', android: 'shield', web: 'shield' }}
              title="Documents unavailable"
              description={error}
            />
            <View style={styles.actionWidth}>
              <AppButton label="Try again" variant="secondary" onPress={() => void loadDocuments()} />
            </View>
          </View>
        ) : (
          <ScrollView
            automaticallyAdjustKeyboardInsets
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            refreshControl={(
              <RefreshControl
                refreshing={isRefreshing}
                onRefresh={() => void loadDocuments(true)}
                tintColor={theme.colors.primary}
              />
            )}
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}>
            <View style={[styles.privacyBox, { borderColor: theme.colors.divider }]}>
              <AppIcon
                name={{ ios: 'lock.doc.fill', android: 'picture_as_pdf', web: 'picture_as_pdf' }}
                size={24}
                color={theme.colors.primary}
              />
              <View style={styles.headerCopy}>
                <AppText variant="bodyStrong">Private PDF library</AppText>
                <AppText variant="caption" tone="secondary">
                  Approved members open files through a short-lived private link. Upload only trusted society documents.
                </AppText>
              </View>
            </View>

            {isAdministrator ? (
              <SurfaceCard style={styles.uploadCard}>
                <View style={styles.sectionHeading}>
                  <View style={[styles.iconBox, { backgroundColor: theme.colors.primarySoft }]}>
                    <AppIcon
                      name={{ ios: 'doc.badge.plus', android: 'upload_file', web: 'upload_file' }}
                      size={23}
                      color={theme.colors.primary}
                    />
                  </View>
                  <View style={styles.headerCopy}>
                    <AppText variant="bodyStrong">Add a community PDF</AppText>
                    <AppText variant="caption" tone="secondary">Owner/admin only · maximum 10 MB</AppText>
                  </View>
                </View>
                <AppButton
                  label={selectedDocument ? 'Choose a different PDF' : 'Choose PDF'}
                  variant="secondary"
                  loading={isPicking}
                  onPress={() => void pickDocument()}
                />
                {selectedDocument ? (
                  <View style={[styles.selectedFile, { backgroundColor: theme.colors.surfaceMuted }]}>
                    <AppIcon
                      name={{ ios: 'doc.fill', android: 'picture_as_pdf', web: 'picture_as_pdf' }}
                      size={22}
                      color={theme.colors.primary}
                    />
                    <View style={styles.headerCopy}>
                      <AppText variant="captionStrong" numberOfLines={2}>{selectedDocument.fileName}</AppText>
                      <AppText variant="micro" tone="secondary">
                        {selectedDocument.fileSize > 0 ? formatBytes(selectedDocument.fileSize) : 'Size checked before upload'}
                      </AppText>
                    </View>
                  </View>
                ) : null}
                <AppTextField
                  label="Document title"
                  value={title}
                  onChangeText={setTitle}
                  maxLength={120}
                  helperText={`${title.length}/120 characters`}
                  placeholder="Annual general meeting minutes"
                />
                {uploadError ? (
                  <AppText accessibilityRole="alert" accessibilityLiveRegion="assertive" variant="caption" tone="danger">
                    {uploadError}
                  </AppText>
                ) : null}
                {notice ? (
                  <AppText accessibilityLiveRegion="polite" variant="caption" tone="success">{notice}</AppText>
                ) : null}
                <AppButton
                  label="Upload private PDF"
                  loading={isUploading}
                  disabled={!validDraft}
                  onPress={() => void uploadDocument()}
                />
              </SurfaceCard>
            ) : null}

            <View style={styles.feedHeading}>
              <AppText variant="subheading">Documents</AppText>
              <AppText variant="caption" tone="secondary">Newest first · approved members only</AppText>
            </View>
            {error ? (
              <View accessibilityRole="alert" style={[styles.messageBox, { backgroundColor: theme.colors.surfaceMuted }]}>
                <AppText variant="caption" tone="danger">{error}</AppText>
              </View>
            ) : null}
            {documents.length === 0 ? (
              <SurfaceCard style={styles.emptyCard}>
                <EmptyState
                  icon={{ ios: 'doc.text.fill', android: 'description', web: 'description' }}
                  title="No community documents"
                  description="Administrator-uploaded PDF notices and records will appear here."
                />
              </SurfaceCard>
            ) : documents.map((document) => (
              <SurfaceCard key={document.document_id} style={styles.documentCard}>
                <View style={styles.sectionHeading}>
                  <View style={[styles.iconBox, { backgroundColor: theme.colors.primarySoft }]}>
                    <AppIcon
                      name={{ ios: 'doc.fill', android: 'picture_as_pdf', web: 'picture_as_pdf' }}
                      size={23}
                      color={theme.colors.primary}
                    />
                  </View>
                  <View style={styles.headerCopy}>
                    <AppText variant="bodyStrong" selectable>{document.title}</AppText>
                    <AppText variant="caption" tone="secondary" numberOfLines={2}>{document.file_name}</AppText>
                    <AppText variant="micro" tone="tertiary">
                      {formatBytes(document.file_size)} · {formatDate(document.created_at)}
                    </AppText>
                    <AppText variant="micro" tone="tertiary">Uploaded by {document.uploader_display_name}</AppText>
                  </View>
                </View>
                <AppButton
                  label="Open private PDF"
                  variant="secondary"
                  loading={openingDocumentId === document.document_id}
                  disabled={openingDocumentId !== null && openingDocumentId !== document.document_id}
                  onPress={() => void openDocument(document)}
                />
              </SurfaceCard>
            ))}
            {hasMore ? (
              <AppButton
                label="Load older documents"
                variant="secondary"
                loading={isLoadingMore}
                onPress={() => void loadMore()}
              />
            ) : null}
          </ScrollView>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  flex: { flex: 1 },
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
  headerCopy: { flex: 1, gap: 2 },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 22,
    paddingBottom: 70,
    gap: 18,
  },
  actionWidth: { width: '100%', maxWidth: 300 },
  content: { padding: 18, paddingBottom: 40, gap: 16 },
  privacyBox: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 11,
  },
  uploadCard: { padding: 16, gap: 13 },
  sectionHeading: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectedFile: {
    minHeight: 64,
    borderRadius: 14,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  feedHeading: { gap: 2 },
  messageBox: { borderRadius: 14, padding: 14 },
  emptyCard: { padding: 18 },
  documentCard: { padding: 16, gap: 14 },
});
