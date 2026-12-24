import type {
  AccountId,
  CurrencyCode,
  Hold,
  IdempotencyKey,
  LedgerEntry,
  Result,
  TransferReceipt,
} from "./types.js";

export interface InvoicePaymentInput {
  readonly idempotencyKey: IdempotencyKey;
  readonly customerAccount: AccountId;
  readonly merchantAccount: AccountId;
  readonly feeAccount: AccountId;
  readonly grossCents: number;
  readonly feeBps: number;
  readonly currency: CurrencyCode;
  readonly invoiceId: string;
}

export interface InvoicePaymentReceipt {
  readonly invoiceId: string;
  readonly merchantTransfer: TransferReceipt;
  readonly feeTransfer: TransferReceipt | null;
  readonly netMerchantCents: number;
  readonly feeCents: number;
}

export interface BillingService {
  settleInvoice(input: InvoicePaymentInput): Promise<Result<InvoicePaymentReceipt>>;
  authorizeInvoice(input: {
    idempotencyKey: IdempotencyKey;
    customerAccount: AccountId;
    merchantAccount: AccountId;
    amountCents: number;
    currency: CurrencyCode;
    invoiceId: string;
  }): Promise<Result<Hold>>;
  captureAuthorization(holdId: string): Promise<Result<TransferReceipt>>;
  voidAuthorization(holdId: string): Promise<Result<Hold>>;
}

export interface AccountStatement {
  readonly accountId: AccountId;
  readonly balanceCents: number;
  readonly availableBalanceCents: number;
  readonly entryCount: number;
  readonly entries: readonly LedgerEntry[];
}

export interface ReportingService {
  getStatement(accountId: AccountId): Promise<Result<AccountStatement>>;
  getWindowedStatement(
    accountId: AccountId,
    fromIso: string,
    toIso: string,
  ): Promise<Result<AccountStatement>>;
}
