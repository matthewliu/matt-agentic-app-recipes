import { pickOne } from "./logic";
import type { PickResult } from "./logic";

export type NativePicker = { pick: () => Promise<unknown>; cancel: () => Promise<void> };

export function createPickerClient(platform: string, load: () => Promise<NativePicker | null>) {
  let generation = 0;
  let pending = false;
  let active: NativePicker | null = null;
  return {
    async pick(): Promise<PickResult> {
      if (pending) return { status: "manual", reason: "unavailable" };
      pending = true;
      const attempt = ++generation;
      try {
        const result = await pickOne(platform, async () => {
          const module = await load();
          if (attempt !== generation) return null;
          if (!module) throw new Error("Contact picker unavailable");
          active = module;
          return module.pick();
        });
        return attempt === generation ? result : { status: "manual", reason: "cancelled" };
      } finally {
        active = null;
        pending = false;
      }
    },
    cancel() {
      generation++;
      // Cancel only this client's active operation. Never load a module to cancel.
      try {
        if (active) void active.cancel().catch(() => {});
      } catch {
        // An unavailable native bridge must not prevent leaving the screen.
      }
    },
  };
}
