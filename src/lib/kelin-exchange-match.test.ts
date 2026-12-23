import { describe, expect, it } from "vitest";
import { chooseKelinExchangeUser } from "./kelin-exchange-match";

const john = {
  role: "ADMIN",
  email: "john@example.com",
  employeeId: "KG0751",
};
const adrian = {
  role: "EMPLOYEE",
  email: "adrian@example.com",
  employeeId: "KG1005",
};

describe("chooseKelinExchangeUser", () => {
  it("keeps a member even when an admin row is also in the candidate set", () => {
    expect(
      chooseKelinExchangeUser([john, adrian], {
        emails: ["adrian@example.com", "john@example.com"],
        employeeIds: ["KG1005"],
      }),
    ).toEqual(adrian);
  });

  it("matches a unique email when no employee ID is present", () => {
    expect(
      chooseKelinExchangeUser([john, adrian], {
        emails: ["adrian@example.com"],
        employeeIds: [],
      }),
    ).toEqual(adrian);
  });

  it("does not pick Admin when two emails match and no employee ID decides", () => {
    expect(
      chooseKelinExchangeUser([john, adrian], {
        emails: ["john@example.com", "adrian@example.com"],
        employeeIds: [],
      }),
    ).toBeNull();
  });
});
