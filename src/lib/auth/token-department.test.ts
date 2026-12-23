import { beforeAll, describe, expect, it } from "vitest";
import { SignJWT } from "jose";
import { signSession, verifySession } from "./token";

const TEST_SECRET = "test-only-secret-for-vitest-0123456789abcdef";

beforeAll(() => {
  process.env.SESSION_SECRET = TEST_SECRET;
});

describe("session token department", () => {
  it("round-trips dept", async () => {
    const token = await signSession({ sub: "u1", ver: 2, dept: "creatives" });
    const payload = await verifySession(token);
    expect(payload?.sub).toBe("u1");
    expect(payload?.ver).toBe(2);
    expect(payload?.dept).toBe("creatives");
  });

  it("treats tokens without dept as R&D tokens", async () => {
    const payload = await verifySession(await signSession({ sub: "u1", ver: 0 }));
    expect(payload?.dept).toBe("rd");

    const legacy = await new SignJWT({ ver: 3 })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject("u2")
      .setIssuedAt()
      .sign(new TextEncoder().encode(TEST_SECRET));
    const legacyPayload = await verifySession(legacy);
    expect(legacyPayload).toMatchObject({ sub: "u2", ver: 3, dept: "rd" });
  });

  it("rejects a token with an unknown dept", async () => {
    const token = await new SignJWT({ ver: 0, dept: "operations" })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject("u1")
      .setIssuedAt()
      .sign(new TextEncoder().encode(TEST_SECRET));
    expect(await verifySession(token)).toBeNull();
  });
});
