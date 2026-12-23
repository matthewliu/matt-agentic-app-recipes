import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const preferences = {
  enabled: true,
  topic: "Getting started",
  recipient: "t***@example.test",
  consent: "none",
  suppressed: false,
  enrollment: { state: "awaiting_consent" },
  sends: [],
  can_opt_in: true,
};

async function signIn(page: Page) {
  await page.route("**/auth/session", (route) => route.fulfill({
    json: { user_id: "google:tester", email: "tester@example.test", csrf_token: "test-csrf" },
  }));
  await page.route("**/api/me", (route) => route.fulfill({ json: {} }));
}

test("consent requires an explicit browser choice and can be withdrawn", async ({ page }) => {
  await signIn(page);
  const changes: boolean[] = [];
  await page.route("**/api/lifecycle/me", (route) => route.fulfill({ json: preferences }));
  await page.route("**/api/lifecycle/consent", (route) => {
    const request = route.request();
    expect(request.method()).toBe("POST");
    expect(request.headers()["x-csrf-token"]).toBe("test-csrf");
    expect(request.headers()["authorization"]).toBeUndefined();
    const { granted } = request.postDataJSON();
    changes.push(granted);
    return route.fulfill({
      json: {
        ...preferences,
        enabled: false,
        consent: granted ? "granted" : "withdrawn",
        enrollment: { state: granted ? "active" : "cancelled" },
        can_opt_in: false,
      },
    });
  });

  await page.goto("/home");
  await page.getByText("Email preferences", { exact: true }).click();
  await expect(page).toHaveURL(/\/email-preferences$/);
  const save = page.getByRole("button", { name: "Save preference" });
  await expect(save).toBeDisabled();
  expect(changes).toEqual([]);
  const choice = page.getByRole("checkbox", { name: "Send me the welcome email and one follow-up" });
  await choice.focus();
  await choice.press("Space");
  await expect(choice).toBeChecked();
  expect(changes).toEqual([]);
  await save.click();
  await expect(page.getByText("Opted in")).toBeVisible();
  await expect(page.getByText("Sending is off.")).toBeVisible();
  await page.getByRole("button", { name: "Stop these emails" }).click();
  await expect(page.getByText("Opted out")).toBeVisible();
  expect(changes).toEqual([true, false]);
});

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(colorScheme, () => {
    test.use({ colorScheme });
    test("preferences have no detected WCAG A or AA violations", async ({ page }) => {
      await signIn(page);
      await page.route("**/api/lifecycle/me", (route) => route.fulfill({ json: preferences }));
      await page.goto("/email-preferences");
      await expect(page.getByRole("checkbox")).toBeVisible();
      const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
      expect(results.violations.map((entry) => entry.id)).toEqual([]);
    });
  });
}
