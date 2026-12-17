// What World hands back to the Pesta voice console: the office's decisions, for the agents to carry out.
// World never calls, texts or emails anyone. When the office picks who fixes a job, the pick waits here; the console
// collects it (GET /world/api/console/outbox), Joy sends the job to that vendor or tech, and the console posts the
// dispatch step back to /world/api/console, so the request's log carries on from A to Z.

export interface Assignment {
  /** Unique; the console keeps each once. */
  id: string;
  /** The console's request ID when the job came from the console. null for a job only World knows. */
  requestId: string | null;
  /** World's key for the job. */
  jobKey: string;
  property: { address: string; city: string | null; state: string | null; zip: string | null; unit: string | null };
  problem: string;
  /** The console's trade key, when known. */
  trade: string | null;
  to: { name: string; role: "vendor" | "inHouse" };
  /** Who picked, and when (milliseconds since 1970, UTC). */
  by: string;
  at: number;
}

/** The outbox as the console reads it: snake case, ISO times. */
export function toWire(a: Assignment) {
  return {
    id: a.id,
    request_id: a.requestId,
    job_key: a.jobKey,
    property: a.property,
    problem: a.problem,
    trade: a.trade,
    assign_to: { name: a.to.name, role: a.to.role === "inHouse" ? "in_house" : "vendor" },
    picked_by: a.by,
    picked_at: new Date(a.at).toISOString(),
  };
}
