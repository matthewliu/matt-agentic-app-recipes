/**
 * iOS and Android: the form is web only. A customer signs in to the phone
 * app through the website in the system browser. The sign-in screen gets
 * nothing extra, and the account screen points to the website. No request
 * is made.
 */

import { render, screen } from "@testing-library/react-native";

import { CustomerAuth } from "@/recipes/customer-auth/CustomerAuth";

beforeEach(() => {
  globalThis.fetch = jest.fn() as typeof fetch;
});

it("renders nothing on the sign-in screen", async () => {
  const view = await render(<CustomerAuth methods={["email", "google"]} onAuthenticated={jest.fn()} />);
  expect(view.toJSON()).toBeNull();
  expect(globalThis.fetch).not.toHaveBeenCalled();
});

it("points to the website on the account screen", async () => {
  await render(<CustomerAuth mode="link" onAuthenticated={jest.fn()} />);
  expect(screen.getByText(/open this app's website/)).toBeTruthy();
  expect(globalThis.fetch).not.toHaveBeenCalled();
});
