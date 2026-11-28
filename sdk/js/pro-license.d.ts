export type LicenseStatus =
  | 'not_activated'
  | 'active'
  | 'offline_grace'
  | 'needs_online'
  | 'clock_tampered'
  | 'expired'
  | 'revoked'
  | 'inactive'
  | 'license_missing'
  | 'device_mismatch'
  | 'invalid'
  | 'not_yet';

export type FeatureValue = boolean | number;

export interface StorageAdapter {
  getItem(key: string): string | null | Promise<string | null>;
  setItem(key: string, value: string): void | Promise<void>;
  removeItem(key: string): void | Promise<void>;
}

export interface MemoryStorage extends StorageAdapter {
  _map: Map<string, string>;
}

export interface ProLicenseOptions {
  productId: string;
  /** 设置页导出的 JWK 对象或 JSON 字符串。请把它钉在应用里。 */
  publicKey: Record<string, unknown> | string;
  apiBase?: string;
  apiPath?: string;
  appVersion?: string;
  deviceName?: string;
  locale?: 'zh' | 'en';
  issuer?: string;
  keyId?: string;
  upgradeUrl?: string;
  autoRefresh?: boolean;
  clockToleranceMs?: number;
  storage?: StorageAdapter;
  fetch?: typeof fetch;
  /** 返回稳定的原始设备标识；SDK 会做 SHA-256 后再上传。 */
  fingerprint?: () => string | Promise<string>;
  /** 自定义 SHA-256 实现（React Native 等环境）。 */
  hash?: (text: string) => string | Promise<string>;
  /** 自定义签名验证（无 WebCrypto 的环境），返回是否有效。 */
  verifySignature?: (
    data: Uint8Array,
    signature: Uint8Array,
    publicKey: Record<string, unknown>,
  ) => boolean | Promise<boolean>;
  stateKey?: string;
  deviceIdKey?: string;
}

export interface LicenseMessage {
  title: string;
  text: string;
}

export interface LicenseReport {
  status: LicenseStatus;
  allowed: boolean;
  isPro: boolean;
  edition: string | null;
  licensee: string | null;
  licenseId: string | null;
  expiresAt: string | null;
  perpetual: boolean;
  daysLeft: number | null;
  features: Record<string, FeatureValue>;
  limits: Record<string, number>;
  fingerprintHash: string | null;
  upgradeUrl: string | null;
  message: LicenseMessage;
  lastCheckedAt: string | null;
  lastError: string | null;
}

export interface GateResult {
  allowed: boolean;
  value: FeatureValue | 0;
  reason: LicenseStatus | null;
}

export class LicenseError extends Error {
  constructor(code: string, message: string, status?: number | null, detail?: unknown);
  code: string;
  status: number | null;
  detail: unknown;
}

export function memoryStorage(initial?: Record<string, string>): MemoryStorage;

export class ProLicense {
  constructor(options: ProLicenseOptions);
  readonly status: LicenseStatus;
  readonly edition: string | null;
  readonly licenseId: string | null;
  /** 当前授权令牌；调用服务端门禁时放在 Authorization: License <token>。 */
  readonly token: string | null;
  readonly fingerprintHash: string | null;
  readonly daysLeft: number | null;
  readonly features: Record<string, FeatureValue>;
  readonly limits: Record<string, number>;

  init(options?: { refresh?: boolean }): Promise<LicenseReport>;
  activate(licenseKey: string, options?: { deviceName?: string }): Promise<LicenseReport>;
  refresh(): Promise<LicenseReport>;
  deactivate(): Promise<LicenseReport>;
  syncRevocations(): Promise<number>;
  destroy(): void;

  isPro(): boolean;
  allowed(): boolean;
  has(featureKey: string): boolean;
  limit(featureKey: string): number;
  gate(featureKey: string): GateResult;
  message(): LicenseMessage;
  report(): LicenseReport;
  onChange(listener: (report: LicenseReport) => void): () => void;
}

export default ProLicense;