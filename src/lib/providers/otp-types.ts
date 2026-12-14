export type OtpBuyInput = {
  providerService: string;
  providerCountry: string;
  maxPriceUsd: number;
  idempotencyKey: string;
};

export type OtpBuyResult = { orderId: string; phoneE164: string; costUsd: number };

export type OtpCheckResult =
  | { state: "waiting" }
  | { state: "received"; code: string | null; text: string }
  | { state: "closed" };

export interface OtpProvider {
  buy(input: OtpBuyInput): Promise<OtpBuyResult>;
  check(orderId: string): Promise<OtpCheckResult>;
  /** Cancel at the provider. Returns false if the provider refused (e.g. already has SMS). */
  cancel(orderId: string): Promise<boolean>;
  balanceUsd(): Promise<number>;
}

/** Thrown when a provider has no numbers or the price moved above our max. Safe to show. */
export class OutOfStockError extends Error {}
