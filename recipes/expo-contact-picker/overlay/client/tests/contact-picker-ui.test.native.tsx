/**
 * The picker screen on the phone builds. The jest ios project has no native
 * contact module, as in Expo Go or an older app binary, so the picker must
 * fall back to manual entry. Android starts with manual entry.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Platform } from "react-native";

import { ContactPicker } from "@/contact-picker";

// The host jest config does not transform @rn-primitives, which the shared
// Button imports for `asChild`. The picker never uses `asChild`.
jest.mock("@rn-primitives/slot", () => ({ Pressable: () => null }));
// The first render in a cold jest cache compiles the shared UI. On a fresh app
// that took more than the 5-second default.
jest.setTimeout(30_000);

it("falls back to manual entry and returns one confirmed method", async () => {
  const onConfirm = jest.fn();
  const onCancel = jest.fn();
  await render(<ContactPicker onConfirm={onConfirm} onCancel={onCancel} />);

  if (Platform.OS === "ios") {
    expect(screen.queryByLabelText("Email address")).toBeNull();
    await fireEvent.press(screen.getByText("Choose one contact"));
    await waitFor(() => expect(screen.getByText(/Contact selection is unavailable here/)).toBeTruthy());
  } else {
    expect(screen.queryByText("Choose one contact")).toBeNull();
  }

  await fireEvent.press(screen.getByText("Phone"));
  await fireEvent.changeText(screen.getByLabelText("Phone number"), "+1 202 555 0100");
  await fireEvent.press(screen.getByText("Review contact method"));
  await fireEvent.press(screen.getByText("Confirm this method"));

  expect(onConfirm).toHaveBeenCalledTimes(1);
  expect(onConfirm).toHaveBeenCalledWith({
    name: "", source: "manual", method: { kind: "phone", label: "phone", value: "+1 202 555 0100" },
  });
  expect(onCancel).not.toHaveBeenCalled();
});

it("keeps an invalid value on the form with an error", async () => {
  const onConfirm = jest.fn();
  await render(<ContactPicker onConfirm={onConfirm} onCancel={jest.fn()} />);
  if (Platform.OS === "ios") await fireEvent.press(screen.getByText("Enter manually"));

  await fireEvent.changeText(screen.getByLabelText("Email address"), "not-an-email");
  await fireEvent.press(screen.getByText("Review contact method"));

  expect(screen.getByText(/Enter an email address such as/)).toBeTruthy();
  expect(screen.queryByText("Confirm this method")).toBeNull();
  expect(onConfirm).not.toHaveBeenCalled();
});
