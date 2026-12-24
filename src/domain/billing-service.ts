import type { LedgerStore } from "../contracts/ledger-store.js";
import type {
  BillingService,
  InvoicePaymentInput,
  InvoicePaymentReceipt,
} from "../contracts/services.js";
import { asIdempotencyKey, type Result } from "../contracts/types.js";

// Pure domain policy depending ONLY on contracts (SE-5).
export class DefaultBillingService implements BillingService {
  constructor(private readonly store: LedgerStore) {}

  async settleInvoice(input: InvoicePaymentInput): Promise<Result<InvoicePaymentReceipt>> {
    if (!Number.isInteger(input.grossCents) || input.grossCents <= 0) {
      return { ok: false, error: { kind: "invalid_amount", amountCents: input.grossCents } };
    }
    if (!Number.isInteger(input.feeBps) || input.feeBps < 0 || input.feeBps > 5000) {
      return { ok: false, error: { kind: "invalid_amount", amountCents: input.feeBps } };
    }
    const feeCents = Math.floor((input.grossCents * input.feeBps) / 10_000);
    const netMerchantCents = input.grossCents - feeCents;

    const merchantRes = await this.store.postTransfer({
      idempotencyKey: asIdempotencyKey(`${input.idempotencyKey}:merchant`),
      fromAccount: input.customerAccount,
      toAccount: input.merchantAccount,
      amountCents: netMerchantCents,
      currency: input.currency,
      memo: `Invoice ${input.invoiceId} net payout`,
    });
    if (!merchantRes.ok) return merchantRes;

    let feeTransfer = null;
    if (feeCents > 0) {
      const feeRes = await this.store.postTransfer({
        idempotencyKey: asIdempotencyKey(`${input.idempotencyKey}:fee`),
        fromAccount: input.customerAccount,
        toAccount: input.feeAccount,
        amountCents: feeCents,
        currency: input.currency,
        memo: `Invoice ${input.invoiceId} platform fee`,
      });
      if (!feeRes.ok) return feeRes;
      feeTransfer = feeRes.value;
    }

    return {
      ok: true,
      value: {
        invoiceId: input.invoiceId,
        merchantTransfer: merchantRes.value,
        feeTransfer,
        netMerchantCents,
        feeCents,
      },
    };
  }
}
