import { requireOptionalNativeModule } from "expo";
import type { NativePicker } from "../../src/contact-picker/client";

export function getNativePicker(): NativePicker | null {
  return requireOptionalNativeModule<NativePicker>("ContactMethodPicker");
}
