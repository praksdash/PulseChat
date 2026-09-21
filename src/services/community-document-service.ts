import * as DocumentPicker from 'expo-document-picker';
import * as WebBrowser from 'expo-web-browser';
import { Linking, Platform } from 'react-native';

import { supabase } from '@/lib/supabase';
import { createClientMessageId } from '@/services/message-service';
import type {
  CommunityDocument,
  PendingCommunityDocument,
  UploadCommunityDocumentInput,
} from '@/types/community';

export const COMMUNITY_DOCUMENT_BUCKET = 'community-documents';
export const COMMUNITY_DOCUMENT_MAX_BYTES = 10 * 1024 * 1024;
export const COMMUNITY_DOCUMENT_SIGNED_URL_SECONDS = 5 * 60;

type StorageErrorLike = {
  message?: string;
  error?: string;
  statusCode?: string | number;
  status?: string | number;
};

function isDuplicateObjectError(error: unknown) {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as StorageErrorLike;
  const status = Number(candidate.statusCode ?? candidate.status);
  const message = `${candidate.error ?? ''} ${candidate.message ?? ''}`.toLowerCase();
  return status === 409 || message.includes('duplicate') || message.includes('already exists');
}

function hasPdfSignature(bytes: ArrayBuffer) {
  if (bytes.byteLength < 5) return false;
  const signature = new Uint8Array(bytes, 0, 5);
  return signature[0] === 0x25
    && signature[1] === 0x50
    && signature[2] === 0x44
    && signature[3] === 0x46
    && signature[4] === 0x2d;
}

export function getCommunityDocumentPath(input: {
  communityId: string;
  userId: string;
  documentId: string;
}) {
  return `${input.communityId}/${input.userId}/${input.documentId}.pdf`;
}

export async function chooseCommunityPdf(): Promise<PendingCommunityDocument | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: 'application/pdf',
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (result.canceled || !result.assets?.[0]) return null;

  const asset = result.assets[0];
  const fileName = asset.name.trim();
  if (!fileName.toLowerCase().endsWith('.pdf')) {
    throw new Error('Choose a PDF document.');
  }
  if (fileName.length < 1 || fileName.length > 160) {
    throw new Error('The PDF file name must contain at most 160 characters.');
  }
  if (typeof asset.size === 'number' && asset.size > COMMUNITY_DOCUMENT_MAX_BYTES) {
    throw new Error('Choose a PDF document no larger than 10 MB.');
  }

  return {
    uri: asset.uri,
    fileName,
    fileSize: asset.size ?? 0,
    mimeType: 'application/pdf',
  };
}

export async function listCommunityDocuments(
  communityId: string,
  cursor?: Pick<CommunityDocument, 'created_at' | 'document_id'>,
  limit = 20,
): Promise<CommunityDocument[]> {
  const { data, error } = await supabase.rpc('list_community_documents', {
    target_community_id: communityId,
    before_created_at: cursor?.created_at ?? null,
    before_document_id: cursor?.document_id ?? null,
    result_limit: limit,
  });
  if (error) {
    if (error.message.toLowerCase().includes('approved community membership')) {
      throw new Error('Only approved members can access community documents.');
    }
    throw new Error(error.message);
  }
  return data ?? [];
}

export async function uploadCommunityDocument(input: UploadCommunityDocumentInput) {
  const title = input.title.trim();
  if (title.length < 2 || title.length > 120) {
    throw new Error('Document title must contain 2 to 120 characters.');
  }

  const response = await fetch(input.document.uri);
  if (!response.ok && Platform.OS === 'web') {
    throw new Error('PulseChat could not read the selected PDF. Please choose it again.');
  }
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength < 1 || bytes.byteLength > COMMUNITY_DOCUMENT_MAX_BYTES) {
    throw new Error('Choose a PDF document between 1 byte and 10 MB.');
  }
  if (!hasPdfSignature(bytes)) {
    throw new Error('The selected file is not a valid PDF document.');
  }

  const documentId = createClientMessageId();
  const storagePath = getCommunityDocumentPath({
    communityId: input.communityId,
    userId: input.userId,
    documentId,
  });
  const { error: uploadError } = await supabase.storage
    .from(COMMUNITY_DOCUMENT_BUCKET)
    .upload(storagePath, bytes, {
      cacheControl: '3600',
      contentType: 'application/pdf',
      upsert: false,
    });
  if (uploadError && !isDuplicateObjectError(uploadError)) {
    throw new Error(uploadError.message);
  }
  const uploadedByThisAttempt = !uploadError;

  const { data, error } = await supabase.rpc('create_community_document', {
    target_community_id: input.communityId,
    target_document_id: documentId,
    target_storage_path: storagePath,
    document_title: title,
    document_file_name: input.document.fileName,
    document_file_size: bytes.byteLength,
  });
  if (error) {
    if (uploadedByThisAttempt) {
      const { error: cleanupError } = await supabase.storage
        .from(COMMUNITY_DOCUMENT_BUCKET)
        .remove([storagePath]);
      if (cleanupError) {
        console.warn('Unable to clean up rejected community document:', cleanupError.message);
      }
    }
    const normalized = error.message.toLowerCase();
    if (normalized.includes('administrator access')) {
      throw new Error('Only a community owner or administrator can upload documents.');
    }
    if (normalized.includes('too many requests')) {
      throw new Error('Too many documents were uploaded. Please wait and try again.');
    }
    throw new Error(error.message);
  }
  if (!data) throw new Error('PulseChat could not save this community document.');
  return data;
}

export async function createCommunityDocumentSignedUrl(storagePath: string) {
  const { data, error } = await supabase.storage
    .from(COMMUNITY_DOCUMENT_BUCKET)
    .createSignedUrl(storagePath, COMMUNITY_DOCUMENT_SIGNED_URL_SECONDS);
  if (error) throw new Error(error.message);
  return data.signedUrl;
}

export async function openCommunityDocument(storagePath: string) {
  const signedUrl = await createCommunityDocumentSignedUrl(storagePath);
  if (Platform.OS === 'web') {
    await Linking.openURL(signedUrl);
    return;
  }
  await WebBrowser.openBrowserAsync(signedUrl, {
    enableBarCollapsing: true,
    showTitle: true,
  });
}
