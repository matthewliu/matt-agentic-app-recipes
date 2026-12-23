export type MethodKind = "email" | "phone";
export type ContactMethod = { kind: MethodKind; label: string; value: string };
export type Selection = { name: string; method: ContactMethod; source: "picker" | "manual" };
export type FallbackReason = "cancelled" | "denied" | "unavailable" | "empty";
export type PickResult =
  | { status: "picked"; selection: Selection }
  | { status: "manual"; reason: FallbackReason };

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Validate the native boundary and copy only approved fields into client state.
export function selectionFrom(value: unknown): Selection | null {
  if (!record(value) || typeof value.name !== "string" || !record(value.method)) return null;
  const method = value.method;
  if (method.kind !== "phone" && method.kind !== "email") return null;
  if (typeof method.value !== "string" || !method.value.trim()) return null;
  return {
    name: value.name.trim(), source: "picker",
    method: { kind: method.kind, label: method.kind, value: method.value.trim() },
  };
}

export async function pickOne(platform: string, open: () => Promise<unknown>): Promise<PickResult> {
  if (platform !== "ios") return { status: "manual", reason: "unavailable" };
  try {
    const value = await open();
    if (value == null) return { status: "manual", reason: "cancelled" };
    const selection = selectionFrom(value);
    return selection ? { status: "picked", selection } : { status: "manual", reason: "empty" };
  } catch (error: unknown) {
    const code = record(error) ? String(error.code ?? "") : "";
    return { status: "manual", reason: /permission|denied/i.test(code) ? "denied" : "unavailable" };
  }
}

export function manualSelection(name: string, kind: MethodKind, input: string): Selection | null {
  const value = input.trim();
  // Syntax checks only; neither format proves ownership or deliverability.
  const valid = kind === "email"
    ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
    : /^[+\d\s().-]+$/.test(value) && value.replace(/\D/g, "").length >= 3;
  if (!valid) return null;
  return { name: name.trim(), method: { kind, value, label: kind }, source: "manual" };
}

export function createAttemptGuard() {
  let generation = 0;
  return {
    begin: () => ++generation,
    invalidate: () => { generation += 1; },
    isCurrent: (attempt: number) => generation === attempt,
  };
}
