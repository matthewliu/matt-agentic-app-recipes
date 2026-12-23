import { requireOptionalNativeModule } from "expo";
import type { StoreKitPort } from "../../src/purchases/purchases";

export interface NativeStoreKit extends StoreKitPort {
  startUpdates(): Promise<void>;
  addListener(event: "transactionUpdated", listener: (event: { signed_transaction: string }) => void): { remove(): void };
}

export function getNativeStoreKit(): NativeStoreKit | null {
  return requireOptionalNativeModule<NativeStoreKit>("StoreKitPurchases");
}
