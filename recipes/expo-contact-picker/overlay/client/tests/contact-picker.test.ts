// Runs in every jest project of the client (ios, android, web, node).
import assert from "node:assert/strict";

import { createPickerClient } from "@/contact-picker/client";
import type { NativePicker } from "@/contact-picker/client";
import { createAttemptGuard, manualSelection, pickOne, selectionFrom } from "@/contact-picker/logic";

const property = { name: " Test Person ", method: { kind: "email", label: "work", value: " one@example.com " } };
const expected = { name: "Test Person", source: "picker", method: { kind: "email", label: "email", value: "one@example.com" } };

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

test("native selection contains one method and strips IDs and unrelated fields", async () => {
  const payload = { ...property, id: "native-id", image: "file://private", emails: ["other@example.com"] };
  assert.deepEqual(await pickOne("ios", async () => payload), { status: "picked", selection: expected });
  assert.deepEqual(selectionFrom({ name: "", method: { kind: "phone", value: "+1 202 555 0100" } }), {
    name: "", source: "picker", method: { kind: "phone", label: "phone", value: "+1 202 555 0100" },
  });
});

test("malformed native output and whole contacts never become a selection", () => {
  for (const payload of [[], {}, { name: "Person", emails: ["one@example.com"] },
    { ...property, method: [{ kind: "email", value: "one@example.com" }] },
    { ...property, name: 12 }, { ...property, method: { kind: "social", value: "handle" } },
    { ...property, method: { kind: "email", value: " " } },
    { ...property, method: { kind: "phone", value: 123 } }]) {
    assert.equal(selectionFrom(payload), null);
  }
});

for (const platform of ["android", "web", "unknown"]) {
  test(`${platform} does not load a native module`, async () => {
    const client = createPickerClient(platform, async () => { assert.fail("module loaded"); });
    assert.deepEqual(await client.pick(), { status: "manual", reason: "unavailable" });
    client.cancel();
  });
}

test("native cancel and empty payload offer manual entry", async () => {
  for (const value of [null, undefined]) {
    assert.deepEqual(await pickOne("ios", async () => value), { status: "manual", reason: "cancelled" });
  }
  assert.deepEqual(await pickOne("ios", async () => ({})), { status: "manual", reason: "empty" });
});

for (const [error, reason] of [
  [{ code: "ERR_MISSING_PERMISSION", message: "private data" }, "denied"],
  [{ code: "ERR_ACCESS_DENIED" }, "denied"],
  [new Error("native module missing"), "unavailable"],
  [{ code: "ERR_PICKER_UNAVAILABLE" }, "unavailable"],
  [{ code: "ERR_PICKER_BUSY" }, "unavailable"],
] as const) {
  test(`picker failure ${reason} offers manual entry without exposing error content`, async () => {
    assert.deepEqual(await pickOne("ios", async () => { throw error; }), { status: "manual", reason });
  });
}

test("missing native binary and loader errors offer manual entry", async () => {
  assert.deepEqual(await createPickerClient("ios", async () => null).pick(), { status: "manual", reason: "unavailable" });
  assert.deepEqual(await createPickerClient("ios", async () => { throw new Error("missing"); }).pick(), { status: "manual", reason: "unavailable" });
});

test("cancellation during module loading prevents later presentation", async () => {
  const ready = deferred<NativePicker>();
  const client = createPickerClient("ios", () => ready.promise);
  const result = client.pick();
  client.cancel();
  ready.resolve({ pick: async () => { assert.fail("presented after cancellation"); }, cancel: async () => {} });
  assert.deepEqual(await result, { status: "manual", reason: "cancelled" });
});

test("cancellation dismisses the active picker and discards a late selection", async () => {
  const result = deferred<unknown>();
  const opened = deferred<void>();
  let cancels = 0;
  const client = createPickerClient("ios", async () => ({
    pick: () => { opened.resolve(); return result.promise; },
    cancel: async () => { cancels++; },
  }));
  const pending = client.pick();
  await opened.promise;
  client.cancel();
  result.resolve(property);
  assert.deepEqual(await pending, { status: "manual", reason: "cancelled" });
  assert.equal(cancels, 1);
  client.cancel();
  assert.equal(cancels, 1);
});

for (const failure of ["sync", "async"]) {
  test(`cancel bridge ${failure} failure still discards the result`, async () => {
    const result = deferred<unknown>();
    const opened = deferred<void>();
    const client = createPickerClient("ios", async () => ({
      pick: () => { opened.resolve(); return result.promise; },
      cancel: () => {
        if (failure === "sync") throw new Error("bridge unavailable");
        return Promise.reject(new Error("bridge unavailable"));
      },
    }));
    const pending = client.pick();
    await opened.promise;
    assert.doesNotThrow(() => client.cancel());
    result.resolve(property);
    assert.deepEqual(await pending, { status: "manual", reason: "cancelled" });
  });
}

test("concurrent taps open only one picker and allow another attempt afterward", async () => {
  const result = deferred<unknown>();
  let opens = 0;
  const client = createPickerClient("ios", async () => ({
    pick: async () => { opens++; return result.promise; }, cancel: async () => {},
  }));
  const first = client.pick();
  assert.deepEqual(await client.pick(), { status: "manual", reason: "unavailable" });
  result.resolve(property);
  assert.deepEqual(await first, { status: "picked", selection: expected });
  assert.equal(opens, 1);
  assert.deepEqual(await client.pick(), { status: "picked", selection: expected });
  assert.equal(opens, 2);
});

test("manual phone/email drafts retain syntax validation", () => {
  assert.deepEqual(manualSelection(" Tester ", "email", " person@example.com "), {
    name: "Tester", source: "manual", method: { kind: "email", label: "email", value: "person@example.com" },
  });
  assert.equal(manualSelection("", "phone", "+44 (0)20 7946 0000")?.method.value, "+44 (0)20 7946 0000");
  for (const value of ["", " ", "a@", "a b@example.com", "a@example.com\nx"]) assert.equal(manualSelection("", "email", value), null);
  for (const value of ["", "12", "call me", "++", "123;456"]) assert.equal(manualSelection("", "phone", value), null);
});

test("manual entry, cancellation, unmount and a newer attempt invalidate late results", () => {
  const guard = createAttemptGuard();
  const first = guard.begin();
  assert.equal(guard.isCurrent(first), true);
  guard.invalidate();
  assert.equal(guard.isCurrent(first), false);
  const second = guard.begin();
  const third = guard.begin();
  assert.equal(guard.isCurrent(second), false);
  assert.equal(guard.isCurrent(third), true);
});
