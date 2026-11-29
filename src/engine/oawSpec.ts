export interface AgentManifest {
  spec_version?: string;
  brand?: {
    name?: string;
    organization?: string;
    description?: string;
    jurisdiction?: string;
    homepage?: string;
  };
  llm_router?: {
    mode?: string;
    supported_providers?: string[];
    browser_execution?: boolean;
    telemetry?: string;
  };
  peer_policy?: {
    default_action?: 'deny' | 'allow' | string;
    require_https?: boolean;
    require_manifest_verification?: boolean;
    max_hop_depth?: number;
  };
  allowed_peers?: string[];
  networks?: Array<{
    id?: string;
    name?: string;
    front_man?: string;
    config_path?: string;
    protocols?: string[];
  }>;
}

export interface AgentNode {
  id: string;
  role: string;
  instructions: string;
  tools: string[];
  delegates_to: string[];
}

export interface AgentNetworkGraph {
  network_id: string;
  version?: string;
  front_man: string;
  description?: string;
  agents: AgentNode[];
}

export type CheckSeverity = 'pass' | 'warn' | 'fail';

export interface AuditCheck {
  id: string;
  category: 'Manifest' | 'BYOK Router' | 'Peer Security' | 'DAG Topology';
  title: string;
  severity: CheckSeverity;
  detail: string;
  weight: number;
}

export interface AuditReport {
  score: number; // 0..100
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  checks: AuditCheck[];
  hasCycle: boolean;
  orphanAgents: string[];
}

export interface AgentTraceStep {
  id: string;
  agentId: string;
  role: string;
  toolUsed: string;
  status: 'ok' | 'warn' | 'fail';
  summary: string;
  latencyMs: number;
}

/**
 * Detects directed cycles in a Neuro SAN agent delegation graph using 3-color DFS.
 */
export function detectGraphCycle(graph: AgentNetworkGraph): boolean {
  const adj = new Map<string, string[]>();
  for (const agent of graph.agents) {
    adj.set(agent.id, agent.delegates_to ?? []);
  }

  // 0 = unvisited, 1 = visiting, 2 = done
  const state = new Map<string, number>();

  const dfs = (nodeId: string): boolean => {
    state.set(nodeId, 1);
    const nexts = adj.get(nodeId) ?? [];
    for (const nxt of nexts) {
      const s = state.get(nxt) ?? 0;
      if (s === 1) return true;
      if (s === 0 && adj.has(nxt) && dfs(nxt)) return true;
    }
    state.set(nodeId, 2);
    return false;
  };

  for (const agent of graph.agents) {
    if ((state.get(agent.id) ?? 0) === 0) {
      if (dfs(agent.id)) return true;
    }
  }
  return false;
}

/**
 * Returns agent IDs that are unreachable from the declared front_man root.
 */
export function findOrphanAgents(graph: AgentNetworkGraph): string[] {
  const byId = new Map<string, AgentNode>();
  for (const agent of graph.agents) {
    byId.set(agent.id, agent);
  }
  if (!byId.has(graph.front_man)) {
    return graph.agents.map((a) => a.id);
  }

  const reachable = new Set<string>();
  const stack = [graph.front_man];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (reachable.has(cur)) continue;
    reachable.add(cur);
    const node = byId.get(cur);
    if (!node) continue;
    for (const child of node.delegates_to ?? []) {
      if (byId.has(child) && !reachable.has(child)) {
        stack.push(child);
      }
    }
  }

  return graph.agents.filter((a) => !reachable.has(a.id)).map((a) => a.id);
}

/**
 * Full Open Agentic Web (OAW) compliance audit across manifest, BYOK router,
 * peer security policies, and Neuro SAN DAG topology.
 */
export function auditOpenAgenticSite(
  manifest: AgentManifest,
  network?: AgentNetworkGraph | null
): AuditReport {
  const checks: AuditCheck[] = [];

  // 1. Spec version & Brand identity
  const hasBrand = Boolean(manifest.brand?.name && manifest.brand?.organization);
  checks.push({
    id: 'manifest-identity',
    category: 'Manifest',
    title: 'Brand & Organization Identity',
    severity: hasBrand ? 'pass' : 'fail',
    detail: hasBrand
      ? `Declared "${manifest.brand?.name}" (${manifest.brand?.organization}, ${manifest.brand?.jurisdiction ?? 'UNSPECIFIED'}).`
      : 'Missing brand.name or brand.organization in agent-manifest.json.',
    weight: 15,
  });

  // 2. Networks declaration
  const validNetworks =
    Array.isArray(manifest.networks) &&
    manifest.networks.length > 0 &&
    manifest.networks.every((n) => Boolean(n.name && n.front_man && n.config_path));
  checks.push({
    id: 'manifest-networks',
    category: 'Manifest',
    title: 'Declarative networks[] Registry',
    severity: validNetworks ? 'pass' : 'fail',
    detail: validNetworks
      ? `${manifest.networks!.length} agent network(s) declared with front_man and config_path.`
      : 'networks[] must declare at least one network with name, front_man, and config_path.',
    weight: 15,
  });

  // 3. BYOK LLM Router
  const byokOk =
    manifest.llm_router?.mode === 'byok' &&
    manifest.llm_router?.browser_execution === true &&
    Array.isArray(manifest.llm_router?.supported_providers) &&
    manifest.llm_router!.supported_providers!.length > 0;
  checks.push({
    id: 'byok-router',
    category: 'BYOK Router',
    title: 'Bring-Your-Own-Key (BYOK) Browser Router',
    severity: byokOk ? 'pass' : manifest.llm_router ? 'warn' : 'fail',
    detail: byokOk
      ? `Browser-side BYOK enabled (${manifest.llm_router!.supported_providers!.join(', ')}).`
      : 'Configure llm_router with mode: "byok", browser_execution: true, and supported_providers[].',
    weight: 15,
  });

  // 4. Peer Policy Guardrails
  const policy = manifest.peer_policy;
  const strictPolicy =
    policy?.default_action === 'deny' &&
    policy?.require_https === true &&
    typeof policy?.max_hop_depth === 'number' &&
    policy.max_hop_depth >= 1 &&
    policy.max_hop_depth <= 5;
  checks.push({
    id: 'peer-policy',
    category: 'Peer Security',
    title: 'Default-Deny Peer Policy & Hop Bounds',
    severity: strictPolicy ? 'pass' : policy ? 'warn' : 'fail',
    detail: strictPolicy
      ? `Default-deny enforced, HTTPS required, max_hop_depth=${policy?.max_hop_depth}.`
      : 'Set peer_policy.default_action="deny", require_https=true, and max_hop_depth between 1 and 5.',
    weight: 20,
  });

  // 5. Allowed Peers Wildcard Check
  const peers = manifest.allowed_peers ?? [];
  const hasWildcard = peers.some((p) => p.trim() === '*' || p.includes('//*'));
  const hasInsecureHttp = peers.some((p) => p.startsWith('http://') && !p.includes('localhost'));
  checks.push({
    id: 'allowed-peers',
    category: 'Peer Security',
    title: 'Scoped HTTPS allowed_peers Allowlist',
    severity:
      peers.length === 0 || hasWildcard || hasInsecureHttp ? 'fail' : 'pass',
    detail: hasWildcard
      ? 'SECURITY RISK: Wildcard "*" detected in allowed_peers.'
      : hasInsecureHttp
        ? 'SECURITY RISK: Unencrypted http:// peer origin found in allowed_peers.'
        : peers.length === 0
          ? 'No allowed_peers declared for cross-domain agent handshakes.'
          : `${peers.length} verified HTTPS peer origin(s) allowlisted.`,
    weight: 15,
  });

  // 6. DAG Topology Analysis
  let hasCycle = false;
  let orphanAgents: string[] = [];
  if (network) {
    hasCycle = detectGraphCycle(network);
    orphanAgents = findOrphanAgents(network);
    const frontManExists = network.agents.some((a) => a.id === network.front_man);

    checks.push({
      id: 'dag-acyclic',
      category: 'DAG Topology',
      title: 'Cycle-Free Neuro SAN Delegation Graph',
      severity: !hasCycle && frontManExists ? 'pass' : 'fail',
      detail: !frontManExists
        ? `Declared front_man "${network.front_man}" not found in agents[].`
        : hasCycle
          ? 'CYCLE DETECTED: Agent delegation graph contains a loop and is not a valid DAG.'
          : `Verified acyclic DAG across ${network.agents.length} agents rooted at "${network.front_man}".`,
      weight: 10,
    });

    checks.push({
      id: 'dag-reachability',
      category: 'DAG Topology',
      title: 'Zero Orphan Agents',
      severity: orphanAgents.length === 0 ? 'pass' : 'warn',
      detail:
        orphanAgents.length === 0
          ? 'All specialist agents are reachable from front_man.'
          : `Unreachable orphan agent(s): ${orphanAgents.join(', ')}.`,
      weight: 10,
    });
  } else {
    checks.push({
      id: 'dag-missing',
      category: 'DAG Topology',
      title: 'Declarative .network.json Loaded',
      severity: 'warn',
      detail: 'No .network.json topology provided; skipped DAG cycle and reachability verification.',
      weight: 20,
    });
  }

  let earned = 0;
  let total = 0;
  for (const c of checks) {
    total += c.weight;
    if (c.severity === 'pass') earned += c.weight;
    else if (c.severity === 'warn') earned += Math.round(c.weight * 0.5);
  }
  const score = total > 0 ? Math.round((earned / total) * 100) : 0;
  const grade: AuditReport['grade'] =
    score >= 90 ? 'A' : score >= 78 ? 'B' : score >= 65 ? 'C' : score >= 50 ? 'D' : 'F';

  return { score, grade, checks, hasCycle, orphanAgents };
}

/**
 * Deterministic browser-side multi-agent execution trace simulating the audit-council DAG.
 */
export function runDeterministicAgentTrace(
  manifest: AgentManifest,
  network: AgentNetworkGraph | null
): { report: AuditReport; steps: AgentTraceStep[] } {
  const report = auditOpenAgenticSite(manifest, network);
  const byCat = (cat: AuditCheck['category']) =>
    report.checks.filter((c) => c.category === cat);

  const summarize = (items: AuditCheck[]) => {
    const fails = items.filter((i) => i.severity === 'fail');
    const warns = items.filter((i) => i.severity === 'warn');
    if (fails.length > 0) return { status: 'fail' as const, msg: fails[0].detail };
    if (warns.length > 0) return { status: 'warn' as const, msg: warns[0].detail };
    return { status: 'ok' as const, msg: items.map((i) => i.title).join(' · ') + ' passed.' };
  };

  const schemaRes = summarize([...byCat('Manifest'), ...byCat('BYOK Router')]);
  const secRes = summarize(byCat('Peer Security'));
  const dagRes = summarize(byCat('DAG Topology'));

  const steps: AgentTraceStep[] = [
    {
      id: 'step-1',
      agentId: 'orchestrator',
      role: 'Front-Man Coordinator',
      toolUsed: 'fetch_manifest',
      status: 'ok',
      summary: `Ingested manifest for "${manifest.brand?.name ?? 'Unknown Site'}" and fanned out 3 specialist tasks.`,
      latencyMs: 12,
    },
    {
      id: 'step-2',
      agentId: 'schema_inspector',
      role: 'Manifest & BYOK Validator',
      toolUsed: 'validate_json_schema',
      status: schemaRes.status,
      summary: schemaRes.msg,
      latencyMs: 18,
    },
    {
      id: 'step-3',
      agentId: 'policy_guardian',
      role: 'Peer Security & CORS Auditor',
      toolUsed: 'check_peer_policy',
      status: secRes.status,
      summary: secRes.msg,
      latencyMs: 15,
    },
    {
      id: 'step-4',
      agentId: 'dag_verifier',
      role: 'Neuro SAN Topology Analyzer',
      toolUsed: 'detect_cycles',
      status: dagRes.status,
      summary: dagRes.msg,
      latencyMs: 11,
    },
    {
      id: 'step-5',
      agentId: 'orchestrator',
      role: 'Front-Man Coordinator',
      toolUsed: 'emit_report',
      status: report.score >= 80 ? 'ok' : report.score >= 60 ? 'warn' : 'fail',
      summary: `Synthesized Open Agentic Web verdict: Grade ${report.grade} (${report.score}/100).`,
      latencyMs: 9,
    },
  ];

  return { report, steps };
}
