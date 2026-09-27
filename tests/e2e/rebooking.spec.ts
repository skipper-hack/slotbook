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

test("a member previews and edits a series, then accepts a reviewer’s alternative", async ({ browser, page }) => {
  const marker = randomUUID().slice(0, 8);
  const memberEmail = `series-member-${marker}@example.com`;
  const adminEmail = `series-reviewer-${marker}@example.com`;
  const room = `series-origin-${marker}`;
  const otherRoom = `series-destination-${marker}`;
  const purpose = `Client review ${marker}`;
  const reviewer = await browser.newContext();
  let day = workspaceDate().add({ days: 2 });
  if (day.dayOfWeek > 5) day = day.add({ days: 8 - day.dayOfWeek });
  const date = day.toString();

  try {
    await db.query(
      `INSERT INTO rooms (slug, name, description, floor, capacity, amenities)
       VALUES ($1, 'Series original', '', 'Floor 4', 5, ARRAY[$3]::text[]),
         ($2, 'Series destination', '', 'Floor 4', 5, ARRAY[$3]::text[])`,
      [room, otherRoom, marker],
    );
    await register(page, "Series member", memberEmail, "/bookings/recurring");
    await expect(page.getByRole("heading", { name: "Recurring requests", exact: true })).toBeVisible();

    await page.getByRole("combobox", { name: "Room", exact: true }).selectOption(room);
    await page.getByLabel("First date").fill(date);
    await page.getByLabel("Start time", { exact: true }).fill("10:00");
    await page.getByRole("combobox", { name: "Weekly occurrences", exact: true }).selectOption("2");
    await page.getByRole("button", { name: "Check availability" }).click();
    await expect(page.getByText("Available", { exact: true })).toHaveCount(2);
    await page.getByLabel("Meeting purpose").fill(purpose);
    await page.getByRole("button", { name: "Request all occurrences" }).click();
    await expect(page.getByRole("status").filter({ hasText: "The series was sent for approval." })).toBeVisible();

    const edits = page.getByRole("link", { name: "Edit occurrence", exact: true });
    await expect(edits).toHaveCount(2);
    await edits.nth(1).click();
    await page.getByRole("combobox", { name: "Start time", exact: true }).selectOption("12:00");
    await expect(page.getByRole("combobox", { name: "Start time", exact: true })).toHaveValue("12:00");
    await page.getByRole("button", { name: "Save occurrence" }).click();
    await expect(page.getByRole("status").filter({ hasText: "The occurrence was updated." })).toBeVisible();
    await expect(page.getByText("Series original · 10:00–11:00", { exact: true })).toHaveCount(1);
    await expect(page.getByText("Series original · 12:00–13:00", { exact: true })).toBeVisible();

    const result = await db.query<{ id: string }>(
      `SELECT b.id FROM bookings b JOIN "user" u ON u.id = b.user_id
       WHERE u.email = $1 AND b.series_id IS NOT NULL ORDER BY b.starts_at LIMIT 1`,
      [memberEmail],
    );

    const adminPage = await reviewer.newPage();
    await register(adminPage, "Series reviewer", adminEmail, "/");
    await expect(adminPage.getByRole("button", { name: "Sign out" })).toBeVisible();
    await db.query(
      'INSERT INTO workspace_admins (user_id) SELECT id FROM "user" WHERE email = $1',
      [adminEmail],
    );

    await adminPage.goto(`/admin/alternatives/${result.rows[0].id}`);
    await adminPage.getByRole("combobox", { name: "Room and time", exact: true }).selectOption(`${otherRoom}|${date}|10:00`);
    await adminPage.getByRole("button", { name: "Send alternative" }).click();
    await expect(adminPage.getByRole("status").filter({ hasText: "Alternative sent" })).toBeVisible();

    await page.goto("/bookings/alternatives");
    const offer = page.getByRole("listitem").filter({ hasText: purpose });
    await expect(offer).toContainText("Series destination");
    await offer.getByRole("button", { name: "Accept" }).click();
    await expect(page.getByRole("status").filter({ hasText: "The alternative room is booked." })).toBeVisible();
    await expect(offer).toContainText("Accepted");

    await page.goto("/bookings/recurring");
    await expect(page.getByText("Series destination · 10:00–11:00", { exact: true })).toBeVisible();
    await expect(page.getByText("Series original · 12:00–13:00", { exact: true })).toBeVisible();
  } finally {
    await reviewer.close();
    await db.query('DELETE FROM "user" WHERE email = ANY($1::text[])', [[memberEmail, adminEmail]]);
    await db.query("DELETE FROM rooms WHERE slug = ANY($1::text[])", [[room, otherRoom]]);
  }
});
