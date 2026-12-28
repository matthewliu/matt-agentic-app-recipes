/**
 * The host login screen with the recipe's edit (RECIPE.md, "Frontend integration") in the
 * iOS and Android build. The phone app keeps the host's Google button. Its sign-in takes
 * the page's redirect lock, and the phone app gives the lock back at once when the sign-in
 * returns, also after a cancel. Copy this test only with that edit of
 * `client/src/app/login.tsx`.
 */

import { act, fireEvent, render, screen } from "@testing-library/react-native";
import type { ReactNode } from "react";

import Login from "@/app/login";

jest.mock("expo-router", () => ({
  Redirect: () => null,
  useLocalSearchParams: () => ({}),
}));

jest.mock("@/components/page", () => {
  const { View: Frame } = jest.requireActual<typeof import("react-native")>("react-native");
  return { Page: ({ children }: { children: ReactNode }) => <Frame>{children}</Frame> };
});

jest.mock("@/recipes/customer-auth/config", () => ({
  METHODS: ["email", "google"],
  APPLE_ON_WEB: false,
  APPLE_ON_IOS: false,
  DELETION_GRACE_DAYS: 30,
}));

// A cancel in the system browser returns without a session.
const mockSignIn = jest.fn(async () => undefined);
jest.mock("@/session", () => ({
  ...jest.requireActual("@/session"),
  useSession: () => ({ status: "signed_out", signIn: mockSignIn, refresh: jest.fn() }),
}));

it("enables the Google button again at once after a cancelled sign-in", async () => {
  await render(<Login />);
  await act(async () => fireEvent.press(screen.getByRole("button", { name: "Sign in with Google" })));
  expect(mockSignIn).toHaveBeenCalledTimes(1);
  // No ten-second wait: the button works again now.
  expect(screen.getByRole("button", { name: "Sign in with Google", disabled: false })).toBeTruthy();
  await act(async () => fireEvent.press(screen.getByRole("button", { name: "Sign in with Google" })));
  expect(mockSignIn).toHaveBeenCalledTimes(2);
});
