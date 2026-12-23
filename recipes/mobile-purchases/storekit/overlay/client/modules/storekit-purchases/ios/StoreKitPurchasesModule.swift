import ExpoModulesCore
import Foundation
import StoreKit

public final class StoreKitPurchasesModule: Module {
  private let store = PurchaseStore()

  public func definition() -> ModuleDefinition {
    Name("StoreKitPurchases")
    Events("transactionUpdated")

    AsyncFunction("purchase") { (productID: String, accountToken: String) async throws -> [String: String] in
      return try await self.store.purchase(productID, accountToken: accountToken)
    }

    AsyncFunction("currentEntitlements") {
      (productIDs: [String], accountToken: String) async throws -> [String] in
      try await self.store.currentEntitlements(productIDs, accountToken: accountToken)
    }

    AsyncFunction("transactionHistory") {
      (productIDs: [String], accountToken: String) async throws -> [String] in
      try await self.store.transactionHistory(productIDs, accountToken: accountToken)
    }

    // TypeScript calls this only after the authenticated server accepts the JWS.
    AsyncFunction("finish") { (signedTransaction: String) async -> Void in
      await self.store.finish(signedTransaction)
    }

    AsyncFunction("startUpdates") { () async -> Void in
      await self.startUpdates(replay: true)
    }

    OnStopObserving("transactionUpdated") {
      let store = self.store
      Task { await store.detachListener() }
    }

    OnCreate {
      Task { [weak self] in await self?.startUpdates() }
    }

    OnDestroy {
      let store = self.store
      Task { await store.stopUpdates() }
    }
  }

  private func startUpdates(replay: Bool = false) async {
    await store.startUpdates(replay: replay) { [weak self] signedTransaction in
      self?.sendEvent("transactionUpdated", ["signed_transaction": signedTransaction])
    }
  }
}

// Keep transaction objects until the server accepts their evidence.
// The actor serializes purchase results, restores and background updates.
private actor PurchaseStore {
  private var pendingToFinish: [String: StoreKit.Transaction] = [:]
  private var bufferedUpdates: [String] = []
  private var listenerReady = false
  private var emitUpdate: (@Sendable (String) -> Void)?
  private var updates: Task<Void, Never>?

  func purchase(_ productID: String, accountToken: String) async throws -> [String: String] {
    guard let uuid = UUID(uuidString: accountToken) else { throw PurchaseFailure.invalidAccount }
    guard let product = try await Product.products(for: [productID]).first else {
      throw PurchaseFailure.productUnavailable
    }
    switch try await product.purchase(options: [.appAccountToken(uuid)]) {
    case .success(let result):
      let signedTransaction = try remember(result)
      return ["outcome": "completed", "signed_transaction": signedTransaction]
    case .userCancelled:
      return ["outcome": "cancelled"]
    case .pending:
      return ["outcome": "pending"]
    @unknown default:
      throw PurchaseFailure.unknownResult
    }
  }

  func currentEntitlements(_ productIDs: [String], accountToken: String) async throws -> [String] {
    guard let account = UUID(uuidString: accountToken) else { throw PurchaseFailure.invalidAccount }
    let products = Set(productIDs)
    var signedTransactions: [String] = []
    for await result in StoreKit.Transaction.currentEntitlements {
      guard case .verified(let transaction) = result,
            products.contains(transaction.productID), transaction.appAccountToken == account else {
        continue
      }
      signedTransactions.append(try remember(result))
    }
    return signedTransactions
  }

  func transactionHistory(_ productIDs: [String], accountToken: String) async throws -> [String] {
    guard let account = UUID(uuidString: accountToken) else { throw PurchaseFailure.invalidAccount }
    let products = Set(productIDs)
    var signedTransactions: [String] = []
    for await result in StoreKit.Transaction.all {
      guard case .verified(let transaction) = result,
            products.contains(transaction.productID), transaction.appAccountToken == account else {
        continue
      }
      // Keep earlier refunds even if the latest transaction is another renewal.
      signedTransactions.append(try remember(result))
    }
    return signedTransactions
  }

  func startUpdates(replay: Bool, _ emit: @escaping @Sendable (String) -> Void) {
    emitUpdate = emit
    if replay { listenerReady = true }
    if updates == nil {
      updates = Task { [weak self] in
        for await result in StoreKit.Transaction.updates {
          guard !Task.isCancelled else { break }
          await self?.receiveUpdate(result)
        }
      }
    }
    guard listenerReady else { return }
    // Drain only actual updates received without a JavaScript listener, once.
    // Lookup and purchase results remain finish handles, never replay events.
    let buffered = bufferedUpdates
    bufferedUpdates.removeAll()
    for signedTransaction in buffered { emit(signedTransaction) }
  }

  func detachListener() {
    listenerReady = false
  }

  private func receiveUpdate(_ result: VerificationResult<StoreKit.Transaction>) {
    guard let signedTransaction = try? remember(result) else { return }
    if listenerReady, let emitUpdate {
      emitUpdate(signedTransaction)
    } else if !bufferedUpdates.contains(signedTransaction) {
      bufferedUpdates.append(signedTransaction)
    }
  }

  func stopUpdates() {
    updates?.cancel()
    updates = nil
    listenerReady = false
    emitUpdate = nil
  }

  func finish(_ signedTransaction: String) async {
    guard let transaction = pendingToFinish[signedTransaction] else { return }
    await transaction.finish()
    pendingToFinish.removeValue(forKey: signedTransaction)
    bufferedUpdates.removeAll { $0 == signedTransaction }
  }

  private func remember(_ result: VerificationResult<StoreKit.Transaction>) throws -> String {
    guard case .verified(let transaction) = result else { throw PurchaseFailure.unverified }
    let signedTransaction = result.jwsRepresentation
    pendingToFinish[signedTransaction] = transaction
    return signedTransaction
  }
}

private enum PurchaseFailure: String, LocalizedError {
  case invalidAccount = "The customer account token is invalid."
  case productUnavailable = "The subscription is not available in StoreKit."
  case unknownResult = "StoreKit returned an unknown purchase result."
  case unverified = "StoreKit could not verify the transaction."

  var errorDescription: String? { rawValue }
}
