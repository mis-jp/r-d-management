import { describe, expect, it } from "vitest";
import { chooseDepartment } from "./departments";

describe("chooseDepartment", () => {
  it("lets an admin of both departments pick", () => {
    expect(
      chooseDepartment([
        { department: "creatives", role: "ADMIN" },
        { department: "rd", role: "ADMIN" },
      ]),
    ).toEqual({ mode: "pick", options: ["rd", "creatives"] });
  });

  it("sends a single-department admin straight in", () => {
    expect(chooseDepartment([{ department: "creatives", role: "ADMIN" }])).toEqual({
      mode: "direct",
      department: "creatives",
    });
  });

  it("sends an admin of one and member of the other to the department they administer", () => {
    expect(
      chooseDepartment([
        { department: "rd", role: "EMPLOYEE" },
        { department: "creatives", role: "ADMIN" },
      ]),
    ).toEqual({ mode: "direct", department: "creatives" });
  });

  it("uses the preferred department for a member of both", () => {
    expect(
      chooseDepartment(
        [
          { department: "rd", role: "EMPLOYEE" },
          { department: "creatives", role: "EMPLOYEE" },
        ],
        "creatives",
      ),
    ).toEqual({ mode: "direct", department: "creatives" });
  });

  it("reports no access when there is no account", () => {
    expect(chooseDepartment([])).toEqual({ mode: "none" });
  });
});
