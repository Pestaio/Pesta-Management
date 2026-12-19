/** "Joy, Sarah and Mike": the agents' own names, as the console has them. */
export function namesOf(agents: { name: string }[]): string {
  const n = agents.map((a) => a.name);
  return n.length > 1 ? `${n.slice(0, -1).join(", ")} and ${n[n.length - 1]}` : (n[0] ?? "Our agents");
}

/** Which agent does which job for this company, by the names the console gives them. null when none is reachable:
 *  the portal then says the job in words ("the front desk"), never a name typed into World. */
export interface AgentNames {
  /** General questions: pets, the pool, amenities. */
  desk: string | null;
  /** Rent, leases, renewals and new homes. */
  leasing: string | null;
  /** Every repair, lockouts and emergencies. */
  urgent: string | null;
}

/** Who answers each kind of ask: repairs and emergencies the maintenance agent, rent the leasing agent, the rest the
 *  front desk. Each falls back to the front desk, then null. */
export function whoAnswers(kind: "fix" | "rent" | "other" | "emergency", n: AgentNames): string | null {
  const who = kind === "fix" || kind === "emergency" ? n.urgent : kind === "rent" ? n.leasing : n.desk;
  return who ?? n.desk;
}

export function agentNames(agents: { name: string; helps: string; urgent: boolean }[]): AgentNames {
  const desk = agents.find((a) => !a.urgent && /^Questions/.test(a.helps)) ?? agents.find((a) => !a.urgent) ?? null;
  const leasing = agents.find((a) => !a.urgent && /lease/i.test(a.helps)) ?? null;
  const urgent = agents.find((a) => a.urgent) ?? null;
  return { desk: desk?.name ?? null, leasing: leasing?.name ?? desk?.name ?? null, urgent: urgent?.name ?? null };
}
