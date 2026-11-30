import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const TOKEN_KEY = 'warrantywise_auth_token';
const AUTH_SNAPSHOT_KEY = 'warrantywise_auth_snapshot';
const ONBOARDING_KEY = 'warrantywise_onboarding_done';
const CUSTOM_API_URL_KEY = 'warrantywise_custom_api_url';
const DISCOVERED_API_URL_KEY = 'warrantywise_discovered_api_url';
const THEME_PREF_KEY = 'warrantywise_theme_pref';

// --- Secure Auth & Preferences ---

export async function saveAuthToken(token: string): Promise<void> {
  if (Platform.OS === 'web') {
    await AsyncStorage.setItem(TOKEN_KEY, token);
    return;
  }
  await SecureStore.setItemAsync(TOKEN_KEY, token);
}

export async function getAuthToken(): Promise<string | null> {
  if (Platform.OS === 'web') {
    return AsyncStorage.getItem(TOKEN_KEY);
  }
  return SecureStore.getItemAsync(TOKEN_KEY);
}

export async function deleteAuthToken(): Promise<void> {
  if (Platform.OS === 'web') {
    await AsyncStorage.removeItem(TOKEN_KEY);
    return;
  }
  await SecureStore.deleteItemAsync(TOKEN_KEY);
}

export async function saveAuthSnapshot(snapshot: { user: unknown; notificationPreferences: unknown }): Promise<void> {
  await AsyncStorage.setItem(AUTH_SNAPSHOT_KEY, JSON.stringify(snapshot));
}

export async function getAuthSnapshot<T>(): Promise<T | null> {
  const raw = await AsyncStorage.getItem(AUTH_SNAPSHOT_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function clearAuthSnapshot(): Promise<void> {
  await AsyncStorage.removeItem(AUTH_SNAPSHOT_KEY);
}

export async function setOnboardingCompleted(completed: boolean): Promise<void> {
  await AsyncStorage.setItem(ONBOARDING_KEY, completed ? '1' : '0');
}

export async function isOnboardingCompleted(): Promise<boolean> {
  const val = await AsyncStorage.getItem(ONBOARDING_KEY);
  return val === '1';
}

export function normalizeApiUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (!parsed.port && /^\d{1,3}(\.\d{1,3}){3}$|^localhost$/i.test(parsed.hostname)) {
      parsed.port = '5000';
    }
    if (!parsed.pathname || parsed.pathname === '/') {
      parsed.pathname = '/api';
    }
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return withScheme;
  }
}

export async function saveCustomApiUrl(url: string): Promise<string> {
  const normalized = normalizeApiUrl(url);
  if (!normalized) {
    await AsyncStorage.removeItem(CUSTOM_API_URL_KEY);
    return '';
  }
  await AsyncStorage.setItem(CUSTOM_API_URL_KEY, normalized);
  return normalized;
}

export async function getCustomApiUrl(): Promise<string | null> {
  return AsyncStorage.getItem(CUSTOM_API_URL_KEY);
}

export async function saveDiscoveredApiUrl(url: string): Promise<void> {
  const normalized = normalizeApiUrl(url);
  if (!normalized) {
    await AsyncStorage.removeItem(DISCOVERED_API_URL_KEY);
    return;
  }
  await AsyncStorage.setItem(DISCOVERED_API_URL_KEY, normalized);
}

export async function getDiscoveredApiUrl(): Promise<string | null> {
  return AsyncStorage.getItem(DISCOVERED_API_URL_KEY);
}

// --- Offline Cache & Sync Queue ---

export type OfflineMutationType =
  | 'CREATE_MAINTENANCE'
  | 'UPDATE_MAINTENANCE_NOTE'
  | 'COMPLETE_MAINTENANCE'
  | 'UPDATE_PRODUCT_NOTE';

export interface OfflineMutation {
  id: string;
  clientMutationId: string;
  type: OfflineMutationType;
  targetId?: string;
  payload: Record<string, unknown>;
  baseVersion?: number;
  createdAt: string;
  status: 'pending' | 'conflict';
  conflictMessage?: string;
}

function cacheKey(userId: string, slice: string): string {
  return `ww_cache_${userId}_${slice}`;
}

function queueKey(userId: string): string {
  return `ww_sync_queue_${userId}`;
}

export async function saveCachedSlice<T>(userId: string, slice: string, data: T): Promise<void> {
  await AsyncStorage.setItem(cacheKey(userId, slice), JSON.stringify(data));
}

export async function loadCachedSlice<T>(userId: string, slice: string): Promise<T | null> {
  const raw = await AsyncStorage.getItem(cacheKey(userId, slice));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function saveCachedDocumentUri(docId: string, localUri: string): Promise<void> {
  await AsyncStorage.setItem(`ww_doc_uri_${docId}`, localUri);
}

export async function getCachedDocumentUri(docId: string): Promise<string | null> {
  return AsyncStorage.getItem(`ww_doc_uri_${docId}`);
}

export async function getOfflineQueue(userId: string): Promise<OfflineMutation[]> {
  const raw = await AsyncStorage.getItem(queueKey(userId));
  if (!raw) return [];
  try {
    return JSON.parse(raw) as OfflineMutation[];
  } catch {
    return [];
  }
}

export async function saveOfflineQueue(userId: string, queue: OfflineMutation[]): Promise<void> {
  await AsyncStorage.setItem(queueKey(userId), JSON.stringify(queue));
}

export async function enqueueOfflineMutation(
  userId: string,
  mutation: Omit<OfflineMutation, 'id' | 'clientMutationId' | 'createdAt' | 'status'>
): Promise<OfflineMutation> {
  const queue = await getOfflineQueue(userId);
  const id = `mut_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const entry: OfflineMutation = {
    ...mutation,
    id,
    clientMutationId: id,
    createdAt: new Date().toISOString(),
    status: 'pending',
  };
  queue.push(entry);
  await saveOfflineQueue(userId, queue);
  return entry;
}

export async function setLastSyncedTimestamp(userId: string): Promise<string> {
  const ts = new Date().toISOString();
  await AsyncStorage.setItem(cacheKey(userId, 'last_synced_at'), ts);
  return ts;
}

export async function getLastSyncedTimestamp(userId: string): Promise<string | null> {
  return AsyncStorage.getItem(cacheKey(userId, 'last_synced_at'));
}

export async function getStoredThemePreference(): Promise<'light' | 'dark' | 'system' | null> {
  const val = await AsyncStorage.getItem(THEME_PREF_KEY);
  if (val === 'light' || val === 'dark' || val === 'system') return val;
  return null;
}

export async function saveStoredThemePreference(mode: 'light' | 'dark' | 'system'): Promise<void> {
  await AsyncStorage.setItem(THEME_PREF_KEY, mode);
}
