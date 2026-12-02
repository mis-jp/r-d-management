import type { NotificationType } from "@prisma/client";

/**
 * Per-user in-app alert preferences. Only the claim and assign alerts are
 * configurable; every other notification type is always delivered.
 */
export type NotificationPrefs = {
  /** Admins: alert when an employee claims an OPEN task. */
  claimAlerts: boolean;
  /** Employees: alert when a task is assigned or reassigned to them. */
  assignAlerts: boolean;
};

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = { claimAlerts: true, assignAlerts: true };

export function parseNotificationPrefs(value: unknown): NotificationPrefs {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { ...DEFAULT_NOTIFICATION_PREFS };
  const record = value as Record<string, unknown>;
  return {
    claimAlerts: typeof record.claimAlerts === "boolean" ? record.claimAlerts : DEFAULT_NOTIFICATION_PREFS.claimAlerts,
    assignAlerts: typeof record.assignAlerts === "boolean" ? record.assignAlerts : DEFAULT_NOTIFICATION_PREFS.assignAlerts,
  };
}

/** Whether a user with these preferences should receive a notification of this type. */
export function wantsNotification(prefs: NotificationPrefs, type: NotificationType): boolean {
  switch (type) {
    case "TASK_CLAIMED":
      return prefs.claimAlerts;
    case "TASK_ASSIGNED":
    case "TASK_REASSIGNED":
      return prefs.assignAlerts;
    default:
      return true;
  }
}

/** Notification types whose recipients may have opted out. */
export const PREFERENCE_CONTROLLED_TYPES: NotificationType[] = ["TASK_CLAIMED", "TASK_ASSIGNED", "TASK_REASSIGNED"];
