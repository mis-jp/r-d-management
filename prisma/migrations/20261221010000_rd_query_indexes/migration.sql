-- Query indexes for every R&D table used by website and mobile lists.

CREATE INDEX IF NOT EXISTS "User_isActive_idx" ON "User"("isActive");
CREATE INDEX IF NOT EXISTS "User_name_idx" ON "User"("name");
CREATE INDEX IF NOT EXISTS "User_email_lower_idx" ON "User" (lower("email"));
CREATE INDEX IF NOT EXISTS "User_employeeId_lower_idx" ON "User" (lower("employeeId"));

CREATE INDEX IF NOT EXISTS "Task_createdById_idx" ON "Task"("createdById");
CREATE INDEX IF NOT EXISTS "Task_deletedById_idx" ON "Task"("deletedById");
CREATE INDEX IF NOT EXISTS "Task_createdAt_idx" ON "Task"("createdAt");
CREATE INDEX IF NOT EXISTS "Task_updatedAt_idx" ON "Task"("updatedAt");
CREATE INDEX IF NOT EXISTS "Task_deletedAt_isArchived_updatedAt_idx" ON "Task"("deletedAt", "isArchived", "updatedAt");
CREATE INDEX IF NOT EXISTS "Task_deletedAt_isArchived_assigneeId_idx" ON "Task"("deletedAt", "isArchived", "assigneeId");
CREATE INDEX IF NOT EXISTS "Task_deletedAt_isArchived_status_idx" ON "Task"("deletedAt", "isArchived", "status");
CREATE INDEX IF NOT EXISTS "Task_deletedAt_assigneeId_isArchived_idx" ON "Task"("deletedAt", "assigneeId", "isArchived");

CREATE INDEX IF NOT EXISTS "Tag_createdAt_idx" ON "Tag"("createdAt");

CREATE INDEX IF NOT EXISTS "Comment_authorId_idx" ON "Comment"("authorId");
CREATE INDEX IF NOT EXISTS "Comment_createdAt_idx" ON "Comment"("createdAt");

CREATE INDEX IF NOT EXISTS "ActivityLog_subjectUserId_idx" ON "ActivityLog"("subjectUserId");
CREATE INDEX IF NOT EXISTS "ActivityLog_action_idx" ON "ActivityLog"("action");
CREATE INDEX IF NOT EXISTS "ActivityLog_action_createdAt_idx" ON "ActivityLog"("action", "createdAt");

CREATE INDEX IF NOT EXISTS "Notification_taskId_idx" ON "Notification"("taskId");
CREATE INDEX IF NOT EXISTS "Notification_isRead_idx" ON "Notification"("isRead");
CREATE INDEX IF NOT EXISTS "Notification_createdAt_idx" ON "Notification"("createdAt");

CREATE INDEX IF NOT EXISTS "Attachment_uploadedById_idx" ON "Attachment"("uploadedById");
CREATE INDEX IF NOT EXISTS "Attachment_createdAt_idx" ON "Attachment"("createdAt");

CREATE INDEX IF NOT EXISTS "_TagToTask_A_index" ON "_TagToTask"("A");
