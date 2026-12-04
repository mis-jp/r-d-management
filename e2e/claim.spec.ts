import { expect, test } from "@playwright/test";
import { employeeAccount, hasEmployeeAccount, login, NO_EMPLOYEE_ACCOUNT } from "./helpers";

// Claiming changes data, so this spec only runs against a QA database.
test.describe("employee claim flow", () => {
  test.skip(process.env.E2E_ALLOW_WRITES !== "1", "Set E2E_ALLOW_WRITES=1 to run tests that change data.");
  test.skip(!hasEmployeeAccount, NO_EMPLOYEE_ACCOUNT);

  test("an employee can claim an OPEN task and is taken to it", async ({ page }) => {
    await login(page, employeeAccount());
    await page.goto("/open-tasks");

    const claim = page.getByRole("button", { name: "Claim task" }).first();
    test.skip((await claim.count()) === 0, "No OPEN tasks are available to claim.");

    await claim.click();
    await expect(page.getByRole("dialog")).toContainText("Claim this task?");
    await page.getByRole("button", { name: "Confirm claim" }).click();

    await expect(page).toHaveURL(/\/tasks\/[^/?#]+/);
  });

  test("the empty OPEN pool links employees to their tasks", async ({ page }) => {
    await login(page, employeeAccount());
    await page.goto("/open-tasks");
    test.skip((await page.getByRole("button", { name: "Claim task" }).count()) > 0, "OPEN pool is not empty.");
    await expect(page.getByRole("link", { name: "View my tasks" })).toBeVisible();
  });
});
