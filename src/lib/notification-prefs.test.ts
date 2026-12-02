import { describe, expect, it } from "vitest";
import { DEFAULT_NOTIFICATION_PREFS, parseNotificationPrefs, wantsNotification } from "./notification-prefs";

describe("parseNotificationPrefs", () => {
  it("defaults everything on for missing or malformed values", () => {
    expect(parseNotificationPrefs(null)).toEqual(DEFAULT_NOTIFICATION_PREFS);
    expect(parseNotificationPrefs("nope")).toEqual(DEFAULT_NOTIFICATION_PREFS);
    expect(parseNotificationPrefs([])).toEqual(DEFAULT_NOTIFICATION_PREFS);
    expect(parseNotificationPrefs({ claimAlerts: "no" })).toEqual(DEFAULT_NOTIFICATION_PREFS);
  });

  it("keeps explicit false values", () => {
    expect(parseNotificationPrefs({ claimAlerts: false, assignAlerts: true })).toEqual({
      claimAlerts: false,
      assignAlerts: true,
    });
  });
});

describe("wantsNotification", () => {
  const off = { claimAlerts: false, assignAlerts: false };

  it("gates claim and assign alerts", () => {
    expect(wantsNotification(off, "TASK_CLAIMED")).toBe(false);
    expect(wantsNotification(off, "TASK_ASSIGNED")).toBe(false);
    expect(wantsNotification(off, "TASK_REASSIGNED")).toBe(false);
  });

  it("always delivers other notification types", () => {
    expect(wantsNotification(off, "COMMENT_ADDED")).toBe(true);
    expect(wantsNotification(off, "TASK_COMPLETED")).toBe(true);
    expect(wantsNotification(off, "MENTIONED")).toBe(true);
  });
});
