import type { StoreKitPort, StoreResult } from "./purchases";

/** Explicit synthetic dependency for tests; never select this in a release build. */
export class SyntheticStoreKit implements StoreKitPort {
  result: StoreResult = { outcome: "completed", signed_transaction: "synthetic-active" };
  proofs: string[] = ["synthetic-active"];
  historyProofs: string[] = [];
  historyProductRequests: string[][] = [];
  products: string[] = [];
  accountTokens: string[] = [];
  restoreCalls = 0;
  finished: string[] = [];
  async purchase(productId: string, accountToken: string): Promise<StoreResult> {
    this.products.push(productId);
    this.accountTokens.push(accountToken);
    return this.result;
  }
  async currentEntitlements(_productIds: string[], _accountToken: string): Promise<string[]> {
    this.restoreCalls += 1;
    return [...this.proofs];
  }
  async transactionHistory(productIds: string[], _accountToken: string): Promise<string[]> {
    this.historyProductRequests.push([...productIds]);
    return [...this.historyProofs];
  }
  async finish(signedTransaction: string): Promise<void> {
    this.finished.push(signedTransaction);
  }
}
