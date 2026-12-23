import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.route("**/auth/session", (route) => route.fulfill({
    json: { user_id: "google:tester", email: "tester@example.test", csrf_token: "test-csrf" },
  }));
  await page.route("**/api/me", (route) => route.fulfill({ json: {} }));
  await page.route("**/api/billing/access", (route) => route.fulfill({
    json: { entitlements: [], account_id: null, mock: false },
  }));
});

test("retries the same offer with the same key and opens only Stripe", async ({ page }) => {
  const requests: { item_key: string; request_key: string }[] = [];
  await page.route("https://checkout.stripe.com/**", (route) => route.fulfill({ body: "Test Stripe page" }));
  await page.route("**/api/billing/checkout", (route) => {
    const request = route.request();
    expect(request.method()).toBe("POST");
    expect(request.headers()["x-csrf-token"]).toBe("test-csrf");
    expect(request.headers()["authorization"]).toBeUndefined();
    requests.push(request.postDataJSON());
    if (requests.length === 1) return route.fulfill({ status: 502 });
    const checkout_url = requests.length === 2
      ? "https://other.example.test/checkout"
      : "https://checkout.stripe.com/test-session";
    return route.fulfill({ status: 201, json: { checkout_url, mock: false } });
  });

  await page.goto("/home");
  await page.getByText("Billing", { exact: true }).click();
  await expect(page).toHaveURL(/\/billing$/);
  const offer = page.getByRole("button", { name: "Choose one-time purchase" });
  await offer.click();
  await expect(page.getByRole("alert")).toContainText("Could not start checkout");
  await offer.click();
  await expect(page.getByRole("alert")).toContainText("Could not open Stripe Checkout");
  await expect(page).toHaveURL(/\/billing$/);
  await offer.click();
  await expect(page).toHaveURL("https://checkout.stripe.com/test-session");
  expect(requests).toHaveLength(3);
  expect(requests[0]).toMatchObject({ item_key: "pilot_once", request_key: expect.any(String) });
  expect(requests[1]).toEqual(requests[0]);
  expect(requests[2]).toEqual(requests[0]);
});

test("success and cancel read access without writing", async ({ page }) => {
  const methods: string[] = [];
  await page.route("**/api/billing/**", (route) => {
    methods.push(route.request().method());
    expect(new URL(route.request().url()).pathname).toBe("/api/billing/access");
    return route.fulfill({ json: { entitlements: [], account_id: null, mock: false } });
  });

  for (const path of ["/billing/success", "/billing/cancel"]) {
    await page.goto(path);
    await expect(page.getByRole("status")).toHaveText("Inactive");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  }
  expect(methods).toEqual(["GET", "GET"]);
});

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(colorScheme, () => {
    test.use({ colorScheme });
    test("offers have no detected WCAG A or AA violations", async ({ page }) => {
      await page.goto("/billing");
      await expect(page.getByRole("button", { name: "Choose monthly subscription" })).toBeEnabled();
      const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
      expect(results.violations.map((entry) => entry.id)).toEqual([]);
    });
  });
}
