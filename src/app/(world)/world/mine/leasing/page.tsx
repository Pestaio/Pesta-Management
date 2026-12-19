import { redirect } from "next/navigation";

// A client's Leasing is now in the main menu (/world/leasing). Older links land here.

export default function MyLeasingPage() {
  redirect("/world/leasing");
}
