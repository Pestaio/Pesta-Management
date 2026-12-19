import { leavePortal } from "@/lib/world/portal-actions";

// "Sign out on this phone", at the foot of a portal opened with its link. For a shared or lost phone.

export function LeavePortal() {
  return (
    <form action={leavePortal} className="wj-leave">
      <button type="submit" className="wn-other">
        Sign out on this phone
      </button>
    </form>
  );
}
