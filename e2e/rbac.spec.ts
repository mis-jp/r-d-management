import { expect, test } from "@playwright/test";
import { adminAccount, employeeAccount, login } from "./helpers";

test.describe("role-based access", () => {
  test("employees are redirected away from admin reports", async ({ page }) => {
    await login(page, employeeAccount());
    await page.goto("/reports");
    await expect(page).toHaveURL(/\/dashboard\?denied=1/);
  });

  test("the report export rejects anonymous requests", async ({ request }) => {
    const res = await request.get("/api/reports/export?type=department");
    expect(res.status()).toBe(401);
  });

  test("the report export rejects employees", async ({ page }) => {
    await login(page, employeeAccount());
    const res = await page.request.get("/api/reports/export?type=department");
    expect(res.status()).toBe(403);
  });

  test("admins can download the department CSV", async ({ page }) => {
    await login(page, adminAccount());
    const res = await page.request.get("/api/reports/export?type=department&range=90d");
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("text/csv");
    expect(await res.text()).toContain("Department report");
  });

  test("admins can download the employee CSV", async ({ page }) => {
    await login(page, adminAccount());
    const res = await page.request.get("/api/reports/export?type=employees&range=90d");
    expect(res.status()).toBe(200);
    expect(await res.text()).toContain("Employee ID");
  });
});
