export interface LicenseClaims {
  v: number;
  iss: string;
  aud: string;
  sub: string;
  jti?: string;
  iat?: number;
  nbf?: number;
  exp: number;
  licExp?: number | null;
  name?: string;
  edition?: string;
  features?: Record<string, boolean | number>;
  limits?: Record<string, number>;
  mch?: string;
  graceDays?: number;
  [key: string]: unknown;
}

export interface VerifyLicenseTokenOptions {
  publicKey: string | Buffer | import('node:crypto').KeyObject;
  issuer?: string;
  productId?: string;
  feature?: string | string[];
  clockToleranceMs?: number;
}

export interface LicenseGateOptions extends VerifyLicenseTokenOptions {
  isRevoked?: (claims: LicenseClaims) => boolean | Promise<boolean>;
  onError?: (error: LicenseGateError, req: unknown, res: unknown) => unknown;
  corsOrigin?: string;
}

export interface GateRequest {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  license?: LicenseClaims;
}

export class LicenseGateError extends Error {
  constructor(status: number, code: string, message: string);
  status: number;
  code: string;
}

export function licenseHasFeature(claims: LicenseClaims, feature: string): boolean;

export function verifyLicenseToken(
  token: string,
  options: VerifyLicenseTokenOptions,
): LicenseClaims;

export function createLicenseGate(
  options: LicenseGateOptions,
): (
  req: GateRequest,
  res: unknown,
  next?: (error?: unknown) => void,
) => boolean | LicenseClaims | undefined | Promise<boolean | LicenseClaims | undefined>;