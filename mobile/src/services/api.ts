import NetInfo from '@react-native-community/netinfo';
import {
  AxiosError,
  InternalAxiosRequestConfig,
  create as createAxios,
  isAxiosError,
} from 'axios';
import Constants from 'expo-constants';
import * as Linking from 'expo-linking';
import { Platform } from 'react-native';
import {
  AmcRecord,
  CalendarEventItem,
  CostAnalysisResult,
  DashboardData,
  DocumentRecord,
  DocumentType,
  FamilyDashboardData,
  FamilyMemberRecord,
  LifecycleTimelineItem,
  MaintenanceRecord,
  NotificationPreference,
  OcrParseResult,
  Product,
  ProductHealthReport,
  QrProductIdentity,
  RepairRecord,
  ResaleSummary,
  User,
  WarrantyClaimRecord,
} from '../types';
import {
  getAuthToken,
  getCustomApiUrl,
  getDiscoveredApiUrl,
  saveCustomApiUrl,
  saveDiscoveredApiUrl,
} from './storage';

const BACKEND_PORT = '5000';

function extractLanApiFromUri(rawUri?: string | null): string | null {
  if (!rawUri) return null;
  const cleaned = rawUri.replace(/^[a-zA-Z+.-]+:\/\//, '').split('/')[0];
  const host = cleaned.split(':')[0]?.trim();
  if (
    !host ||
    host === '127.0.0.1' ||
    host === 'localhost' ||
    host.endsWith('.exp.direct') ||
    host.endsWith('.expo.dev')
  ) {
    return null;
  }
  return `http://${host}:${BACKEND_PORT}/api`;
}

function getExpoHostApiUrl(): string | null {
  const fromConfig =
    extractLanApiFromUri(Constants.expoConfig?.hostUri) ||
    extractLanApiFromUri(
      (Constants as unknown as { expoGoConfig?: { debuggerHost?: string } }).expoGoConfig?.debuggerHost
    );
  if (fromConfig) return fromConfig;
  try {
    return extractLanApiFromUri(Linking.createURL(''));
  } catch {
    return null;
  }
}

function normalizePublicApiUrl(raw?: string): string | undefined {
  const trimmed = raw?.trim().replace(/\/+$/, '');
  if (!trimmed) return undefined;
  return trimmed.endsWith('/api') ? trimmed : `${trimmed}/api`;
}

const envApiUrl = normalizePublicApiUrl(process.env.EXPO_PUBLIC_API_URL);
const DEFAULT_API_URL =
  (envApiUrl?.startsWith('https://') ? envApiUrl : getExpoHostApiUrl()) ||
  envApiUrl ||
  (Platform.OS === 'android'
    ? `http://10.0.2.2:${BACKEND_PORT}/api`
    : `http://localhost:${BACKEND_PORT}/api`);

let activeApiUrl: string | null = null;
let discoveryPromise: Promise<string | null> | null = null;

let onUnauthorized: (() => void) | null = null;
export function registerUnauthorizedHandler(cb: () => void) {
  onUnauthorized = cb;
}

export async function resolveApiBaseUrl(): Promise<string> {
  if (activeApiUrl) return activeApiUrl;
  const customUrl = await getCustomApiUrl();
  if (customUrl) {
    // Ignore stale local http:// override when production HTTPS env URL is configured
    if (!envApiUrl?.startsWith('https://') || customUrl.startsWith('https://')) {
      return customUrl;
    }
  }
  if (envApiUrl?.startsWith('https://')) {
    return envApiUrl;
  }
  return (await getDiscoveredApiUrl()) || DEFAULT_API_URL;
}

export async function applyCustomApiUrl(rawUrl: string): Promise<string> {
  const saved = await saveCustomApiUrl(rawUrl);
  activeApiUrl = saved || null;
  if (!saved) {
    return (await discoverWorkingApiUrl()) || DEFAULT_API_URL;
  }
  return saved;
}

async function probeServerHealth(baseUrl: string, timeoutMs = 1100): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${baseUrl}/health`, {
      method: 'GET',
      signal: controller.signal,
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { success?: boolean; service?: string };
    return Boolean(data?.success && data?.service === 'warrantywise-api');
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function findFirstHealthy(candidates: string[], timeoutMs: number): Promise<string | null> {
  if (candidates.length === 0) return Promise.resolve(null);
  return new Promise((resolve) => {
    let remaining = candidates.length;
    let settled = false;
    for (const candidate of candidates) {
      void probeServerHealth(candidate, timeoutMs).then((ok) => {
        remaining -= 1;
        if (ok && !settled) {
          settled = true;
          resolve(candidate);
        } else if (remaining === 0 && !settled) {
          resolve(null);
        }
      });
    }
  });
}

async function scanWifiSubnetForServer(): Promise<string | null> {
  if (Platform.OS === 'web') return null;
  const net = await NetInfo.fetch();
  if (net.type !== 'wifi') return null;
  const localIp = (net.details as { ipAddress?: string | null } | null)?.ipAddress;
  if (!localIp || !/^\d{1,3}(\.\d{1,3}){3}$/.test(localIp)) return null;

  const parts = localIp.split('.');
  const subnet = `${parts[0]}.${parts[1]}.${parts[2]}`;
  const selfOctet = Number(parts[3]);
  const octets: number[] = [1];
  for (let i = 2; i <= 254; i += 1) {
    if (i !== selfOctet) octets.push(i);
  }

  for (let i = 0; i < octets.length; i += 32) {
    const batch = octets.slice(i, i + 32).map((o) => `http://${subnet}.${o}:${BACKEND_PORT}/api`);
    const hit = await findFirstHealthy(batch, 550);
    if (hit) return hit;
  }
  return null;
}

export async function discoverWorkingApiUrl(options?: {
  forceSubnetScan?: boolean;
}): Promise<string | null> {
  if (discoveryPromise) return discoveryPromise;

  discoveryPromise = (async () => {
    const [customUrl, savedDiscovered] = await Promise.all([
      getCustomApiUrl(),
      getDiscoveredApiUrl(),
    ]);

    const webHostUrl =
      Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.hostname
        ? `http://${window.location.hostname}:${BACKEND_PORT}/api`
        : null;

    const httpsCandidates = [customUrl, envApiUrl].filter(
      (u): u is string => Boolean(u && u.startsWith('https://'))
    );
    if (httpsCandidates.length > 0 && !options?.forceSubnetScan) {
      const httpsHit = await findFirstHealthy(Array.from(new Set(httpsCandidates)), 8000);
      if (httpsHit) {
        activeApiUrl = httpsHit;
        await saveDiscoveredApiUrl(httpsHit);
        if (customUrl && !customUrl.startsWith('https://')) {
          await saveCustomApiUrl('');
        }
        return httpsHit;
      }
      // Keep configured HTTPS endpoint active even while free-tier server wakes up
      if (envApiUrl?.startsWith('https://')) {
        activeApiUrl = envApiUrl;
        return envApiUrl;
      }
    }

    const candidates = Array.from(
      new Set(
        [
          customUrl,
          savedDiscovered,
          getExpoHostApiUrl(),
          envApiUrl,
          webHostUrl,
          `http://127.0.0.1:${BACKEND_PORT}/api`,
          `http://localhost:${BACKEND_PORT}/api`,
          Platform.OS === 'android' ? `http://10.0.2.2:${BACKEND_PORT}/api` : null,
          Platform.OS === 'android' ? `http://10.0.3.2:${BACKEND_PORT}/api` : null,
        ].filter((u): u is string => Boolean(u))
      )
    );

    const fastHit = await findFirstHealthy(candidates, 1200);
    const found =
      fastHit || (options?.forceSubnetScan ? await scanWifiSubnetForServer() : null);

    if (found) {
      activeApiUrl = found;
      await saveDiscoveredApiUrl(found);
      // Clear stale local-IP manual override if another LAN/emulator host is now active
      if (customUrl && customUrl !== found && !customUrl.startsWith('https://')) {
        await saveCustomApiUrl('');
      }
    }
    return found;
  })();

  try {
    return await discoveryPromise;
  } finally {
    discoveryPromise = null;
  }
}

export const apiClient = createAxios({ baseURL: DEFAULT_API_URL, timeout: 60000 });

apiClient.interceptors.request.use(async (config) => {
  config.baseURL = await resolveApiBaseUrl();
  const token = await getAuthToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

apiClient.interceptors.response.use(
  (r) => r,
  async (error: AxiosError) => {
    const reqConfig = error.config as
      | (InternalAxiosRequestConfig & { _retriedDiscovery?: boolean })
      | undefined;
    const url = reqConfig?.url || '';

    if (!error.response && reqConfig && !reqConfig._retriedDiscovery) {
      const customUrl = await getCustomApiUrl();
      if (!customUrl?.startsWith('https://') && !envApiUrl?.startsWith('https://')) {
        reqConfig._retriedDiscovery = true;
        const found = await discoverWorkingApiUrl({ forceSubnetScan: true });
        if (found) {
          reqConfig.baseURL = found;
          return apiClient.request(reqConfig);
        }
      }
    }

    if (
      error.response?.status === 401 &&
      onUnauthorized &&
      !url.includes('/auth/login') &&
      !url.includes('/auth/register')
    ) {
      onUnauthorized();
    }
    return Promise.reject(error);
  }
);

export function extractErrorMessage(err: unknown): string {
  if (isAxiosError(err)) {
    const msg = (err.response?.data as { error?: { message?: string } } | undefined)?.error?.message;
    if (msg) return msg;
    if (err.code === 'ECONNABORTED') return 'Request timed out. Check your server connection.';
    if (!err.response) return 'Unable to reach WarrantyWise server. Please check your internet connection and try again.';
    return `Request failed (${err.response.status}).`;
  }
  return err instanceof Error ? err.message : 'An unexpected error occurred.';
}

const get = <T>(url: string, params?: Record<string, unknown>) =>
  apiClient.get<{ data: T }>(url, { params }).then((r) => r.data.data);
const post = <T>(url: string, body?: unknown) =>
  apiClient.post<{ data: T }>(url, body).then((r) => r.data.data);
const put = <T>(url: string, body?: unknown) =>
  apiClient.put<{ data: T }>(url, body).then((r) => r.data.data);
const del = (url: string) => apiClient.delete(url).then(() => undefined);

export interface FileUploadAsset {
  uri: string;
  name: string;
  mimeType: string;
}

export interface ProductInput {
  productName: string;
  brand: string;
  modelNumber?: string;
  serialNumber?: string;
  category: string;
  purchaseDate: string;
  purchasePrice?: number;
  currency?: string;
  sellerName?: string;
  invoiceNumber?: string;
  warrantyDurationMonths: number;
  warrantyStartDate?: string;
  warrantyEndDate?: string;
  extendedWarrantyProvider?: string;
  extendedWarrantyMonths?: number;
  extendedWarrantyCost?: number;
  warrantyTransferable?: boolean;
  transferredToName?: string;
  transferredToEmail?: string;
  transferredAt?: string;
  lifecycleStatus?: string;
  resalePrice?: number;
  resaleDate?: string;
  resaleBuyerName?: string;
  disposalMethod?: string;
  familyMemberId?: string | null;
  sharedWithFamily?: boolean;
  allowDuplicate?: boolean;
  version?: number;
  productImageDocumentId?: string;
  invoiceDocumentId?: string;
  additionalNotes?: string;
}

export const authApi = {
  register: (p: { name: string; email: string; password: string; phone?: string }) =>
    post<{ token: string; user: User; notificationPreferences: NotificationPreference }>('/auth/register', p),
  login: (p: { email: string; password: string }) =>
    post<{ token: string; user: User; notificationPreferences: NotificationPreference }>('/auth/login', p),
  getMe: () => get<{ user: User; notificationPreferences: NotificationPreference }>('/auth/me'),
  updateProfile: (p: Partial<User>) => put<{ user: User }>('/auth/me', p).then((d) => d.user),
  forgotPassword: (email: string) =>
    post<{ message: string; devResetCode?: string }>('/auth/forgot-password', { email }),
  resetPassword: (p: { email: string; code: string; newPassword: string }) =>
    post<{ message: string }>('/auth/reset-password', p),
  getNotificationPreferences: () => get<NotificationPreference>('/auth/notifications'),
  updateNotificationPreferences: (p: Partial<NotificationPreference>) =>
    put<NotificationPreference>('/auth/notifications', p),
};

export const dashboardApi = {
  getStats: () => get<DashboardData>('/dashboard/stats'),
  getUpcomingExpiries: (days = 30) => get<Product[]>('/dashboard/upcoming-expiries', { days }),
};

export const productsApi = {
  list: (params?: { search?: string; category?: string; status?: string; familyMemberId?: string; includeShared?: boolean; sort?: string }) =>
    get<Product[]>('/products', params),
  getById: (id: string) => get<Product>(`/products/${id}`),
  create: (p: ProductInput) => post<Product>('/products', p),
  update: (id: string, p: Partial<ProductInput>) => put<Product>(`/products/${id}`, p),
  remove: (id: string) => del(`/products/${id}`),
  getLifecycle: (id: string) => get<LifecycleTimelineItem[]>(`/products/${id}/lifecycle`),
  getCostAnalysis: (id: string) => get<CostAnalysisResult>(`/products/${id}/cost-analysis`),
  getHealthScore: (id: string) => get<ProductHealthReport>(`/products/${id}/health-score`),
  getResaleSummary: (id: string) => get<ResaleSummary>(`/products/${id}/resale-summary`),
  regenerateQr: (id: string) => post<{ qrToken: string; qrGeneratedAt: string }>(`/products/${id}/qr/regenerate`),
  lookupByQr: (qrToken: string) => get<QrProductIdentity>(`/products/qr/${encodeURIComponent(qrToken)}`),
};

export const repairsApi = {
  listAll: () => get<RepairRecord[]>('/repairs'),
  listByProduct: (productId: string) => get<RepairRecord[]>(`/repairs/${productId}`),
  create: (p: {
    productId: string;
    repairDate: string;
    problemDescription: string;
    repairCenter: string;
    repairCost?: number;
    repairStatus: string;
    repairInvoiceDocumentId?: string;
    additionalNotes?: string;
  }) => post<RepairRecord>('/repairs', p),
  update: (id: string, p: Record<string, unknown>) => put<RepairRecord>(`/repairs/${id}`, p),
  remove: (id: string) => del(`/repairs/${id}`),
};

function appendFileToForm(form: FormData, field: string, file: FileUploadAsset) {
  const part: { uri: string; name: string; type: string } = {
    uri: file.uri,
    name: file.name,
    type: file.mimeType,
  };
  form.append(field, part as unknown as Blob);
}

export const documentsApi = {
  list: (params?: { productId?: string; type?: string; search?: string }) => get<DocumentRecord[]>('/documents', params),
  upload: async (params: {
    file: FileUploadAsset;
    title: string;
    type: DocumentType;
    productId?: string;
    repairId?: string;
    amcId?: string;
    claimId?: string;
  }) => {
    const form = new FormData();
    appendFileToForm(form, 'file', params.file);
    form.append('title', params.title);
    form.append('type', params.type);
    if (params.productId) form.append('productId', params.productId);
    if (params.repairId) form.append('repairId', params.repairId);
    if (params.amcId) form.append('amcId', params.amcId);
    if (params.claimId) form.append('claimId', params.claimId);
    const res = await apiClient.post<{ data: DocumentRecord }>('/documents', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 45000,
    });
    return res.data.data;
  },
  remove: (id: string) => del(`/documents/${id}`),
  getDownloadUrl: async (id: string) => `${await resolveApiBaseUrl()}/documents/${id}/download`,
};

export const ocrApi = {
  parseInvoiceImage: async (file: FileUploadAsset) => {
    const form = new FormData();
    appendFileToForm(form, 'image', file);
    const res = await apiClient.post<{ data: OcrParseResult }>('/ocr/parse-invoice', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 60000,
    });
    return res.data.data;
  },
};

export const amcApi = {
  list: (params?: { productId?: string; status?: string }) => get<AmcRecord[]>('/amc', params),
  create: (p: Record<string, unknown>) => post<AmcRecord>('/amc', p),
  update: (id: string, p: Record<string, unknown>) => put<AmcRecord>(`/amc/${id}`, p),
  logVisit: (id: string) => post<AmcRecord>(`/amc/${id}/visit`),
  remove: (id: string) => del(`/amc/${id}`),
};

export const maintenanceApi = {
  list: (params?: { productId?: string; status?: string }) => get<MaintenanceRecord[]>('/maintenance', params),
  create: (p: Record<string, unknown>) => post<MaintenanceRecord>('/maintenance', p),
  update: (id: string, p: Record<string, unknown>) => put<MaintenanceRecord>(`/maintenance/${id}`, p),
  complete: (id: string, p: Record<string, unknown>) => post<MaintenanceRecord>(`/maintenance/${id}/complete`, p),
  remove: (id: string) => del(`/maintenance/${id}`),
};

export const claimsApi = {
  list: (params?: { productId?: string; status?: string }) =>
    apiClient.get<{ data: WarrantyClaimRecord[]; disclaimer: string }>('/claims', { params }).then((r) => r.data),
  prepare: (productId: string) =>
    get<{
      productId: string;
      warrantyMetrics: Product['warrantyMetrics'];
      requiredDocuments: string[];
      checklist: WarrantyClaimRecord['checklist'];
      disclaimer: string;
    }>(`/claims/prepare/${productId}`),
  create: (p: Record<string, unknown>) =>
    apiClient.post<{ data: WarrantyClaimRecord; disclaimer: string }>('/claims', p).then((r) => r.data),
  update: (id: string, p: Record<string, unknown>) =>
    apiClient.put<{ data: WarrantyClaimRecord; disclaimer: string }>(`/claims/${id}`, p).then((r) => r.data),
  remove: (id: string) => del(`/claims/${id}`),
};

export const familyApi = {
  getDashboard: () => get<FamilyDashboardData>('/family'),
  addMember: (p: {
    name: string;
    relationship: string;
    email?: string;
    permissions?: FamilyMemberRecord['permissions'];
  }) => post<FamilyMemberRecord>('/family/members', p),
  removeMember: (id: string) => del(`/family/members/${id}`),
  assignProduct: (p: { productId: string; familyMemberId?: string | null; sharedWithFamily?: boolean }) =>
    post('/family/assign', p),
};

export const calendarApi = {
  getEvents: (params?: { from?: string; to?: string }) => get<CalendarEventItem[]>('/calendar', params),
};
