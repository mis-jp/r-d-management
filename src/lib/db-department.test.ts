import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { creativesDatasourceUrl, db, dbFor } from "./db";
import { runInDepartment } from "./department-context";

describe("creativesDatasourceUrl", () => {
  it("adds the creatives schema and keeps other parameters", () => {
    const out = creativesDatasourceUrl(
      "postgresql://u:p@host/db?sslmode=require&pool_timeout=30",
    );
    const url = new URL(out);
    expect(url.searchParams.get("schema")).toBe("creatives");
    expect(url.searchParams.get("sslmode")).toBe("require");
    expect(url.searchParams.get("pool_timeout")).toBe("30");
  });
});

describe("dbFor", () => {
  it("returns a separate, stable client per department", () => {
    vi.stubEnv("DATABASE_URL", "postgresql://u:p@localhost:5432/db");
    const rd = dbFor("rd");
    const creatives = dbFor("creatives");
    expect(creatives).not.toBe(rd);
    expect(dbFor("creatives")).toBe(creatives);
    expect(dbFor("rd")).toBe(rd);
    vi.unstubAllEnvs();
  });
});

describe("db (department-routed)", () => {
  it("sends calls to the client of the current department scope", async () => {
    vi.stubEnv("DATABASE_URL", "postgresql://u:p@localhost:5432/db");
    const rdCount = vi.spyOn(dbFor("rd").user, "count").mockResolvedValue(1 as never);
    const crCount = vi.spyOn(dbFor("creatives").user, "count").mockResolvedValue(2 as never);

    await expect(runInDepartment("creatives", () => db.user.count())).resolves.toBe(2);
    await expect(runInDepartment("rd", () => db.user.count())).resolves.toBe(1);
    expect(crCount).toHaveBeenCalledTimes(1);
    expect(rdCount).toHaveBeenCalledTimes(1);

    rdCount.mockRestore();
    crCount.mockRestore();
    vi.unstubAllEnvs();
  });

  it("defaults to R&D outside a request", async () => {
    vi.stubEnv("DATABASE_URL", "postgresql://u:p@localhost:5432/db");
    const rdCount = vi.spyOn(dbFor("rd").user, "count").mockResolvedValue(5 as never);
    await expect(db.user.count()).resolves.toBe(5);
    rdCount.mockRestore();
    vi.unstubAllEnvs();
  });
});
