"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { fromZodError, toActionError, type ActionResult, type FormState } from "@/lib/action-result";
import { createSession, getCurrentUser, type SessionUser } from "@/lib/auth/session";
import { invalidateTags, invalidateUsers } from "@/lib/cache";
import { currentDepartment } from "@/lib/department-context";
import { AppError } from "@/lib/errors";
import { formToObject, idSchema } from "@/lib/validations/common";
import {
  adminResetPasswordSchema,
  adminUpdateUserSchema,
  changePasswordSchema,
  createUserSchema,
  notificationPrefsSchema,
  tagSchema,
  updateProfileSchema,
} from "@/lib/validations/user";
import * as users from "@/server/services/user-service";
import * as tags from "@/server/services/tag-service";

async function actor(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) throw new AppError("Your session has expired. Please sign in again.", "UNAUTHORIZED");
  return user;
}

function refreshUsers(userId?: string) {
  invalidateUsers(userId);
  revalidatePath("/", "layout");
}

function refreshTags() {
  invalidateTags();
  revalidatePath("/", "layout");
}

// --- Admin: user management -------------------------------------------------

export async function createUserAction(_prev: FormState, formData: FormData): Promise<FormState> {
  let userId: string;
  try {
    const user = await actor();
    const parsed = createUserSchema.safeParse(formToObject(formData));
    if (!parsed.success) return fromZodError(parsed.error);
    const created = await users.createUser(user, parsed.data);
    userId = created.id;
  } catch (error) {
    return toActionError(error);
  }
  refreshUsers(userId);
  redirect(`/employees/${userId}?created=1`);
}

export async function updateUserAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await actor();
    const parsed = adminUpdateUserSchema.safeParse(formToObject(formData));
    if (!parsed.success) return fromZodError(parsed.error);
    await users.adminUpdateUser(user, parsed.data);
    refreshUsers(parsed.data.userId);
    return { ok: true, message: "Account updated." };
  } catch (error) {
    return toActionError(error);
  }
}

export async function setUserActiveAction(userId: string, active: boolean): Promise<ActionResult> {
  try {
    const user = await actor();
    const targetId = idSchema.parse(userId);
    await users.setUserActive(user, targetId, active === true);
    refreshUsers(targetId);
    return { ok: true, message: active ? "Account activated." : "Account deactivated." };
  } catch (error) {
    return toActionError(error);
  }
}

export async function resetPasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await actor();
    const parsed = adminResetPasswordSchema.safeParse(formToObject(formData));
    if (!parsed.success) return fromZodError(parsed.error);
    await users.adminResetPassword(user, parsed.data.userId, parsed.data.password);
    refreshUsers(parsed.data.userId);
    return { ok: true, message: "Password reset. The user has been signed out of all sessions." };
  } catch (error) {
    return toActionError(error);
  }
}

// --- Self-service profile -------------------------------------------------

export async function updateProfileAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await actor();
    const parsed = updateProfileSchema.safeParse(formToObject(formData));
    if (!parsed.success) return fromZodError(parsed.error);
    await users.updateOwnProfile(user, parsed.data);
    refreshUsers(user.id);
    return { ok: true, message: "Profile saved." };
  } catch (error) {
    return toActionError(error);
  }
}

export async function changePasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await actor();
    const parsed = changePasswordSchema.safeParse(formToObject(formData));
    if (!parsed.success) return fromZodError(parsed.error);
    const version = await users.changeOwnPassword(user, parsed.data.currentPassword, parsed.data.newPassword);
    // Other sessions are revoked by the version bump; keep this one signed in.
    await createSession(user.id, version, await currentDepartment());
    refreshUsers(user.id);
    return { ok: true, message: "Password changed. Other sessions have been signed out." };
  } catch (error) {
    return toActionError(error);
  }
}

export async function updateNotificationPrefsAction(prefs: { claimAlerts: boolean; assignAlerts: boolean }): Promise<ActionResult> {
  try {
    const user = await actor();
    const parsed = notificationPrefsSchema.safeParse(prefs);
    if (!parsed.success) return { ok: false, error: "Invalid notification settings." };
    await users.updateNotificationPrefs(user, parsed.data);
    return { ok: true, message: "Notification settings saved." };
  } catch (error) {
    return toActionError(error);
  }
}

// --- Admin: tags -------------------------------------------------------------

export async function createTagAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await actor();
    const parsed = tagSchema.safeParse(formToObject(formData));
    if (!parsed.success) return fromZodError(parsed.error);
    await tags.createTag(user, parsed.data.name, parsed.data.color);
    refreshTags();
    return { ok: true, message: "Tag created." };
  } catch (error) {
    return toActionError(error);
  }
}

export async function updateTagAction(input: { id: string; name: string; color?: string }): Promise<ActionResult> {
  try {
    const user = await actor();
    const parsed = tagSchema.safeParse(input);
    if (!parsed.success) return fromZodError(parsed.error);
    await tags.updateTag(user, idSchema.parse(input.id), parsed.data.name, parsed.data.color);
    refreshTags();
    return { ok: true, message: "Tag updated." };
  } catch (error) {
    return toActionError(error);
  }
}

export async function deleteTagAction(id: string): Promise<ActionResult> {
  try {
    const user = await actor();
    await tags.deleteTag(user, idSchema.parse(id));
    refreshTags();
    return { ok: true, message: "Tag deleted." };
  } catch (error) {
    return toActionError(error);
  }
}
