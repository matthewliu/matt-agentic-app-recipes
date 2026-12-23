import { Platform } from "react-native";
import { createPickerClient } from "./client";

const client = createPickerClient(Platform.OS, async () => {
  const { getNativePicker } = await import("../../modules/contact-method-picker");
  return getNativePicker();
});

export const pickContact = client.pick;
export const cancelContactPicker = client.cancel;
