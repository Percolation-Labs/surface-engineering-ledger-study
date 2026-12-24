import type { Clock } from "../contracts/enterprise-types.js";
import type { HoldAllocator } from "./contract.js";

/**
 * Reclaims open authorization holds whose TTL has elapsed.
 */
export class HoldExpirySweeper {
  constructor(
    private readonly allocator: HoldAllocator,
    private readonly clock: Clock,
  ) {}

  async sweepExpired(): Promise<readonly string[]> {
    const nowMs = this.clock.now().getTime();
    const released: string[] = [];
    for (const hold of this.allocator.listOpenHolds()) {
      if (Date.parse(hold.expiresAt) <= nowMs) {
        const res = await this.allocator.release(hold.holdId);
        if (res.ok) released.push(hold.holdId);
      }
    }
    return released;
  }
}
