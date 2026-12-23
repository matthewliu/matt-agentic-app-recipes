import { useEffect, useId, useRef, useState } from "react";
import { Platform, TextInput, View } from "react-native";

import { Button } from "@/components/button";
import { Text } from "@/components/text";
import { createAttemptGuard, manualSelection } from "./logic";
import type { FallbackReason, MethodKind, Selection } from "./logic";
import { cancelContactPicker, pickContact } from "./native";

const fallback: Record<FallbackReason, string> = {
  cancelled: "No contact selected. Enter a phone number or email address below.",
  denied: "Contact selection was denied. Enter a phone number or email address below.",
  unavailable: "Contact selection is unavailable here. Enter a phone number or email address below.",
  empty: "This contact has no phone number or email address. Enter one below.",
};

type Stage =
  | { kind: "start" }
  | { kind: "picking" }
  | { kind: "manual"; reason?: FallbackReason }
  | { kind: "review"; selection: Selection };

// Only the iOS build has the system picker. Android and the web start with
// manual entry, so the person types the value.
const firstStage = (): Stage => ({ kind: Platform.OS === "ios" ? "start" : "manual" });

export function ContactPicker({ onConfirm, onCancel }: {
  onConfirm: (selection: Selection) => void;
  onCancel: () => void;
}) {
  const [stage, setStage] = useState<Stage>(firstStage);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<MethodKind>("email");
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const guard = useRef(createAttemptGuard()).current;
  const picking = useRef(false);
  const confirmed = useRef(false);
  useEffect(() => () => { guard.invalidate(); cancelContactPicker(); }, [guard]);

  function clearDraft() {
    guard.invalidate();
    cancelContactPicker();
    setName("");
    setValue("");
    setError("");
    setKind("email");
    setStage(firstStage());
  }

  function enterManually() {
    clearDraft();
    setStage({ kind: "manual" });
  }

  function changeMethodKind(next: MethodKind) {
    if (next === kind) return;
    setKind(next);
    setValue("");
    setError("");
  }

  async function openPicker() {
    if (picking.current) return;
    picking.current = true;
    confirmed.current = false;
    clearDraft();
    const attempt = guard.begin();
    setStage({ kind: "picking" });
    const result = await pickContact();
    picking.current = false;
    if (!guard.isCurrent(attempt)) return;
    setStage(result.status === "picked"
      ? { kind: "review", selection: result.selection }
      : { kind: "manual", reason: result.reason });
  }

  function reviewManual() {
    const selection = manualSelection(name, kind, value);
    if (!selection) {
      setError(kind === "email"
        ? "Enter an email address such as person@example.com."
        : "Enter a phone number using digits and optional +, spaces, parentheses, dots or hyphens.");
      return;
    }
    confirmed.current = false;
    setError("");
    setStage({ kind: "review", selection });
  }

  return (
    <View className="gap-md">
      <Text variant="h2">Choose a contact method</Text>
      <Text variant="muted">Select one phone number or email address, then confirm your choice.</Text>
      {Platform.OS === "ios" && stage.kind !== "review" && (
        <Button
          className="self-start"
          disabled={stage.kind === "picking"}
          aria-busy={stage.kind === "picking"}
          onPress={() => { void openPicker(); }}
        >
          <Text>{stage.kind === "picking" ? "Opening contacts…" : "Choose one contact"}</Text>
        </Button>
      )}
      {stage.kind === "manual" && (
        <View className="gap-md">
          {stage.reason && <Text aria-live="polite" variant="muted">{fallback[stage.reason]}</Text>}
          <Field label="Name (optional)" value={name} onChange={setName} />
          <View role="radiogroup" aria-label="Contact method" className="flex-row flex-wrap gap-sm">
            <MethodOption label="Email" selected={kind === "email"} onPress={() => changeMethodKind("email")} />
            <MethodOption label="Phone" selected={kind === "phone"} onPress={() => changeMethodKind("phone")} />
          </View>
          <Field
            label={kind === "email" ? "Email address" : "Phone number"}
            value={value}
            onChange={(next) => { setValue(next); setError(""); }}
            keyboardType={kind === "email" ? "email-address" : "phone-pad"}
            autoComplete={kind === "email" ? "email" : "tel"}
          />
          {error ? (
            <View role="alert">
              <Text className="text-danger">{error}</Text>
            </View>
          ) : null}
          <Button className="self-start" onPress={reviewManual}>
            <Text>Review contact method</Text>
          </Button>
        </View>
      )}
      {stage.kind === "review" && (
        <View className="gap-sm">
          <Text variant="h2">Confirm contact method</Text>
          {!!stage.selection.name && <Text>{stage.selection.name}</Text>}
          <Text variant="small">{stage.selection.method.kind === "email" ? "Email" : "Phone"}</Text>
          <Text selectable>{stage.selection.method.value}</Text>
          <View className="flex-row flex-wrap gap-sm">
            <Button onPress={() => {
              if (confirmed.current) return;
              confirmed.current = true;
              const selection = stage.selection;
              clearDraft();
              onConfirm(selection);
            }}>
              <Text>Confirm this method</Text>
            </Button>
            <Button variant="ghost" onPress={() => { clearDraft(); }}>
              <Text>Choose again</Text>
            </Button>
          </View>
        </View>
      )}
      <View className="flex-row flex-wrap gap-sm">
        {stage.kind !== "manual" && (
          <Button variant="ghost" onPress={enterManually}>
            <Text>Enter manually</Text>
          </Button>
        )}
        <Button variant="ghost" onPress={() => { clearDraft(); onCancel(); }}>
          <Text>Cancel</Text>
        </Button>
      </View>
    </View>
  );
}

function MethodOption({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Button
      role="radio"
      aria-checked={selected}
      variant={selected ? "primary" : "secondary"}
      onPress={onPress}
    >
      <Text>{label}</Text>
    </Button>
  );
}

function Field({ label, value, onChange, keyboardType = "default", autoComplete }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  keyboardType?: "default" | "email-address" | "phone-pad";
  autoComplete?: "email" | "tel";
}) {
  // nativeID must be a plain token on the web; React's useId adds colons.
  const id = `contact-field-${useId().replace(/[^A-Za-z0-9_-]/g, "")}`;
  return (
    <View className="gap-xs">
      <Text nativeID={id} variant="small" className="font-medium text-ink">{label}</Text>
      <TextInput
        aria-labelledby={id}
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        keyboardType={keyboardType}
        autoComplete={autoComplete}
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={320}
        // The border marks the empty field, so it uses `muted` (3:1 or more, WCAG 1.4.11).
        className="min-h-11 rounded-md border border-muted bg-surface px-md font-body text-base text-ink focus:border-focus"
      />
    </View>
  );
}
