import { BIN_RETENTION_DAYS } from "./constants";

const DAY_MS = 24 * 60 * 60 * 1000;

export function binPurgeAt(deletedAt: Date, retentionDays = BIN_RETENTION_DAYS): Date {
  return new Date(deletedAt.getTime() + retentionDays * DAY_MS);
}

export function binCutoff(now = new Date(), retentionDays = BIN_RETENTION_DAYS): Date {
  return new Date(now.getTime() - retentionDays * DAY_MS);
}

/** Whole days remaining before permanent deletion. 0 means it is due for purge. */
export function daysLeftInBin(deletedAt: Date, now = new Date(), retentionDays = BIN_RETENTION_DAYS): number {
  const ms = binPurgeAt(deletedAt, retentionDays).getTime() - now.getTime();
  if (ms <= 0) return 0;
  return Math.ceil(ms / DAY_MS);
}
