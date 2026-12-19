/** "Joy, Sarah and Mike": the agents' own names, as the console has them. */
export function namesOf(agents: { name: string }[]): string {
  const n = agents.map((a) => a.name);
  return n.length > 1 ? `${n.slice(0, -1).join(", ")} and ${n[n.length - 1]}` : (n[0] ?? "Our agents");
}

/** Which agent does which job for this company, by the names the console gives them. null when none is reachable:
 *  the portal then says the job in words ("the front desk"), never a name typed into World. */
export interface AgentNames {
  desk: string | null;
  leasing: string | null;
  urgent: string | null;
}

export function agentNames(agents: { name: string; helps: string; urgent: boolean }[]): AgentNames {
  const desk = agents.find((a) => !a.urgent && /^Questions/.test(a.helps)) ?? agents.find((a) => !a.urgent) ?? null;
  const leasing = agents.find((a) => !a.urgent && /lease/i.test(a.helps)) ?? null;
  const urgent = agents.find((a) => a.urgent) ?? null;
  return { desk: desk?.name ?? null, leasing: leasing?.name ?? desk?.name ?? null, urgent: urgent?.name ?? null };
}
