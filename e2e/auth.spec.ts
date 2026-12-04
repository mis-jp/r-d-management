import { expect, test } from "@playwright/test";
import { employeeAccount, hasEmployeeAccount, login, NO_EMPLOYEE_ACCOUNT } from "./helpers";

test.describe("authentication", () => {
  test("signed-out visitors are sent to the login page", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole("button", { name: "Sign in to workspace" })).toBeVisible();
  });

  test("a wrong password keeps the user on the login page", async ({ page }) => {
    test.skip(!hasEmployeeAccount, NO_EMPLOYEE_ACCOUNT);
    const { id } = employeeAccount();
    await page.goto("/login");
    await page.getByLabel("Employee ID or email").fill(id);
    await page.getByLabel("Password", { exact: true }).fill("definitely-wrong-password-123");
    await page.getByRole("button", { name: "Sign in to workspace" }).click();
    await expect(page).toHaveURL(/\/login/);
  });

  test("an employee can sign in with employee ID and password", async ({ page }) => {
    test.skip(!hasEmployeeAccount, NO_EMPLOYEE_ACCOUNT);
    await login(page, employeeAccount());
    await expect(page).not.toHaveURL(/\/login/);
  });
});
