import { redirect } from "next/navigation";

// A client company's own World now opens at /world, with the same menu as everyone's (current-user.ts picks their
// company from their signed session). Older links land here.

export default function MyWorldPage() {
  redirect("/world");
}
