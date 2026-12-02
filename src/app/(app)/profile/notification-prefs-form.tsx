"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { updateNotificationPrefsAction } from "@/server/actions/user-actions";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import type { NotificationPrefs } from "@/lib/notification-prefs";

export function NotificationPrefsForm({ initial, role }: { initial: NotificationPrefs; role: "ADMIN" | "EMPLOYEE" }) {
  const [prefs, setPrefs] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [pending, startTransition] = useTransition();
  const dirty = prefs.claimAlerts !== saved.claimAlerts || prefs.assignAlerts !== saved.assignAlerts;

  function save() {
    startTransition(async () => {
      const res = await updateNotificationPrefsAction(prefs);
      if (res.ok) {
        setSaved(prefs);
        toast.success(res.message ?? "Notification settings saved.");
      } else {
        toast.error(res.error);
      }
    });
  }

  return (
    <Card>
      <CardHeader
        title="Notifications"
        description="Choose which task alerts appear in your notifications list."
      />
      <CardBody className="space-y-4">
        {role === "ADMIN" ? (
          <Toggle
            id="pref-claim-alerts"
            checked={prefs.claimAlerts}
            onChange={(checked) => setPrefs((p) => ({ ...p, claimAlerts: checked }))}
            label="When an employee claims an OPEN task"
            hint="Sent to admins and the task's creator."
          />
        ) : (
          <Toggle
            id="pref-assign-alerts"
            checked={prefs.assignAlerts}
            onChange={(checked) => setPrefs((p) => ({ ...p, assignAlerts: checked }))}
            label="When a task is assigned or reassigned to me"
            hint="Other task updates are always shown."
          />
        )}
        <div className="flex justify-end">
          <Button type="button" onClick={save} loading={pending} disabled={!dirty || pending}>
            Save notification settings
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}

function Toggle({
  id,
  checked,
  onChange,
  label,
  hint,
}: {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  hint: string;
}) {
  return (
    <label htmlFor={id} className="flex cursor-pointer items-start gap-3 text-sm">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 size-4 accent-brand-600"
      />
      <span>
        <span className="block font-medium text-slate-800">{label}</span>
        <span className="block text-xs text-slate-500">{hint}</span>
      </span>
    </label>
  );
}
