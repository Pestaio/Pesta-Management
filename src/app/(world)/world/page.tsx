import { redirect } from "next/navigation";

// Until a direction is picked, the town page shows the sketches.
export default function WorldPage() {
  redirect("/world/directions");
}
