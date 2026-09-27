import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { createTestPool } from "./database";
import { workspaceDate } from "../../src/lib/schedule";

const db = createTestPool();

async function register(page: Page, name: string, email: string, returnTo: string) {
  await page.goto(`/auth?mode=register&returnTo=${encodeURIComponent(returnTo)}`);
  await page.getByLabel("Full name").fill(name);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("member-test-passphrase");
  await page.getByRole("button", { name: "Create account" }).click();
}

test.afterAll(() => db.end());

test("a member requests a room, an administrator approves, and the member sees the decision", async ({ browser, page }) => {
  const marker = randomUUID().slice(0, 8);
  const memberEmail = `member-${marker}@example.com`;
  const adminEmail = `admin-${marker}@example.com`;
  const room = `room-${marker}`;
  const purpose = `Team planning ${marker}`;
  const firstDay = workspaceDate().add({ days: 2 });
  const date = firstDay.dayOfWeek > 5 ? firstDay.add({ days: 8 - firstDay.dayOfWeek }) : firstDay;
  const finder = `/?room=${room}&date=${date}&duration=60`;
  const reviewer = await browser.newContext();

  try {
    await db.query(
      "INSERT INTO rooms (slug, name, description, floor, capacity, amenities) VALUES ($1, 'Planning Room', '', 'Floor 4', 5, '{Display}')",
      [room],
    );

    await register(page, "Planning member", memberEmail, finder);
    await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();

    await page.goto("/admin");
    await expect(page.getByRole("heading", { name: "My bookings" })).toBeVisible();
    await page.goto(finder);
    await page.getByRole("link", { name: "10:00", exact: true }).click();
    await page.getByLabel("What is the room for?").fill(purpose);
    await page.getByRole("button", { name: "Send booking request" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Request sent" })).toBeVisible();
    const booking = page.getByRole("listitem").filter({ hasText: purpose });
    await expect(booking).toContainText("Awaiting review");

    const adminPage = await reviewer.newPage();
    await register(adminPage, "Workspace reviewer", adminEmail, "/");
    await expect(adminPage.getByRole("button", { name: "Sign out" })).toBeVisible();
    await db.query(
      'INSERT INTO workspace_admins (user_id) SELECT id FROM "user" WHERE email = $1',
      [adminEmail],
    );

    await adminPage.goto("/");
    await expect(adminPage).toHaveURL(/\/admin$/);
    const navigation = adminPage.getByRole("navigation", { name: "Main navigation" });
    await expect(navigation.getByRole("link")).toHaveText(["Review requests", "Calendar", "Reports"]);
    await expect(adminPage.getByRole("link", { name: "Furnir Coworking" })).toHaveAttribute("href", "/admin");

    await navigation.getByRole("link", { name: "Calendar", exact: true }).click();
    await expect(adminPage.getByRole("heading", { name: "Room calendar" })).toBeVisible();
    await navigation.getByRole("link", { name: "Reports", exact: true }).click();
    await expect(adminPage.getByRole("heading", { name: "Room utilization" })).toBeVisible();

    await adminPage.goto("/bookings");
    await expect(adminPage).toHaveURL(/\/admin$/);

    const request = adminPage.getByRole("listitem").filter({ hasText: purpose });
    await expect(request).toContainText("Requested by Planning member");
    await request.getByRole("button", { name: "Approve" }).click();
    await expect(adminPage.getByRole("status").filter({ hasText: "Booking approved" })).toBeVisible();
    await adminPage.getByRole("link", { name: "Reviewed", exact: true }).click();
    const reviewed = adminPage.getByRole("listitem").filter({ hasText: purpose });
    await expect(reviewed).toContainText("Approved");
    await expect(reviewed).toContainText("Reviewed by Workspace reviewer");

    await page.reload();
    await expect(booking).toContainText("Approved");
    await page.goto(finder);
    await expect(page.getByRole("button", { name: "10:00, unavailable", exact: true })).toBeDisabled();

    await page.getByRole("link", { name: "My bookings" }).click();
    await booking.getByRole("button", { name: "Cancel booking" }).click();
    await expect(booking).toContainText("Cancelled");
    await page.goto(finder);
    await expect(page.getByRole("link", { name: "10:00", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page.getByRole("link", { name: "Sign in", exact: true })).toBeVisible();
  } finally {
    await reviewer.close();
    await db.query('DELETE FROM "user" WHERE email = ANY($1::text[])', [[memberEmail, adminEmail]]);
    await db.query("DELETE FROM rooms WHERE slug = $1", [room]);
  }
});

test("the room finder fits a mobile viewport and provides a keyboard skip link", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#main$/);
  await expect(page.getByRole("heading", { name: "Availability" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
