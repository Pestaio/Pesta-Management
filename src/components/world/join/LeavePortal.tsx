import { leavePortal } from "@/lib/world/portal-actions";
import { SignOutForm } from "../sign-in/SignOutForm";

// "Sign out on this phone", at the foot of a portal opened with its link. For a shared or lost phone.

export function LeavePortal() {
  return <SignOutForm action={leavePortal} className="wj-leave" button="wn-other" label="Sign out on this phone" />;
}
