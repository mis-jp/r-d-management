import { expect, type Page } from "@playwright/test";

export type E2EAccount = { id: string; password: string };

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name}. Set it to a QA account before running the E2E suite.`);
  return value;
}

/**
 * Credentialed tests are skipped (not failed) when the QA accounts are not configured, so a
 * missing secret reads as "reduced coverage" instead of a broken build. Set the four
 * E2E_* variables (GitHub Actions secrets in CI) to run them.
 */
export const hasEmployeeAccount = Boolean(process.env.E2E_EMPLOYEE_ID && process.env.E2E_EMPLOYEE_PASSWORD);
export const hasAdminAccount = Boolean(process.env.E2E_ADMIN_ID && process.env.E2E_ADMIN_PASSWORD);
export const NO_EMPLOYEE_ACCOUNT = "E2E_EMPLOYEE_ID / E2E_EMPLOYEE_PASSWORD are not set.";
export const NO_ADMIN_ACCOUNT = "E2E_ADMIN_ID / E2E_ADMIN_PASSWORD are not set.";

export function employeeAccount(): E2EAccount {
  return { id: requiredEnv("E2E_EMPLOYEE_ID"), password: requiredEnv("E2E_EMPLOYEE_PASSWORD") };
}

export function adminAccount(): E2EAccount {
  return { id: requiredEnv("E2E_ADMIN_ID"), password: requiredEnv("E2E_ADMIN_PASSWORD") };
}

/** Signs in through the real login form. Leaves the page on the post-login destination. */
export async function login(page: Page, account: E2EAccount) {
  await page.goto("/login");
  await page.getByLabel("Employee ID or email").fill(account.id);
  await page.getByLabel("Password", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: "Sign in to workspace" }).click();
  await expect(page).not.toHaveURL(/\/login/);
}
