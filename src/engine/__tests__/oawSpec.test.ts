import { describe, expect, it } from 'vitest';
import {
  auditOpenAgenticSite,
  detectGraphCycle,
  findOrphanAgents,
  runDeterministicAgentTrace,
  type AgentManifest,
  type AgentNetworkGraph,
} from '../oawSpec';

const VALID_MANIFEST: AgentManifest = {
  spec_version: 'oaw-mvp-1.0',
  brand: {
    name: 'MeshAudit',
    organization: 'MeshAudit Open Web Initiative',
    jurisdiction: 'GLOBAL',
  },
  llm_router: {
    mode: 'byok',
    supported_providers: ['openai', 'gemini'],
    browser_execution: true,
  },
  peer_policy: {
    default_action: 'deny',
    require_https: true,
    max_hop_depth: 3,
  },
  allowed_peers: ['https://nanda.media.mit.edu', 'https://cognizant.com'],
  networks: [
    {
      id: 'audit-council',
      name: 'Audit Council',
      front_man: 'orchestrator',
      config_path: './networks/audit-council.network.json',
    },
  ],
};

const VALID_GRAPH: AgentNetworkGraph = {
  network_id: 'audit-council',
  front_man: 'orchestrator',
  agents: [
    {
      id: 'orchestrator',
      role: 'Front-Man',
      instructions: 'Coordinate',
      tools: ['fetch_manifest'],
      delegates_to: ['schema_inspector', 'policy_guardian'],
    },
    {
      id: 'schema_inspector',
      role: 'Validator',
      instructions: 'Validate',
      tools: ['validate_json_schema'],
      delegates_to: [],
    },
    {
      id: 'policy_guardian',
      role: 'Security',
      instructions: 'Audit',
      tools: ['check_peer_policy'],
      delegates_to: [],
    },
  ],
};

describe('Open Agentic Web (OAW) compliance engine', () => {
  it('scores a fully spec-compliant site 100/100 Grade A', () => {
    const report = auditOpenAgenticSite(VALID_MANIFEST, VALID_GRAPH);
    expect(report.score).toBe(100);
    expect(report.grade).toBe('A');
    expect(report.hasCycle).toBe(false);
    expect(report.orphanAgents).toEqual([]);
  });

  it('flags wildcard allowed_peers as a security failure', () => {
    const insecure: AgentManifest = {
      ...VALID_MANIFEST,
      allowed_peers: ['*'],
    };
    const report = auditOpenAgenticSite(insecure, VALID_GRAPH);
    const peerCheck = report.checks.find((c) => c.id === 'allowed-peers');
    expect(peerCheck?.severity).toBe('fail');
    expect(report.score).toBeLessThan(90);
  });

  it('detects delegation cycles in non-DAG agent graphs', () => {
    const cyclic: AgentNetworkGraph = {
      network_id: 'bad-loop',
      front_man: 'a',
      agents: [
        { id: 'a', role: 'A', instructions: '', tools: [], delegates_to: ['b'] },
        { id: 'b', role: 'B', instructions: '', tools: [], delegates_to: ['a'] },
      ],
    };
    expect(detectGraphCycle(cyclic)).toBe(true);
    const report = auditOpenAgenticSite(VALID_MANIFEST, cyclic);
    expect(report.hasCycle).toBe(true);
    expect(report.checks.find((c) => c.id === 'dag-acyclic')?.severity).toBe('fail');
  });

  it('detects unreachable orphan agents', () => {
    const withOrphan: AgentNetworkGraph = {
      ...VALID_GRAPH,
      agents: [
        ...VALID_GRAPH.agents,
        { id: 'rogue_agent', role: 'Orphan', instructions: '', tools: [], delegates_to: [] },
      ],
    };
    expect(findOrphanAgents(withOrphan)).toEqual(['rogue_agent']);
  });

  it('produces a 5-step deterministic multi-agent trace', () => {
    const { report, steps } = runDeterministicAgentTrace(VALID_MANIFEST, VALID_GRAPH);
    expect(report.grade).toBe('A');
    expect(steps.length).toBe(5);
    expect(steps[0].agentId).toBe('orchestrator');
    expect(steps[4].toolUsed).toBe('emit_report');
  });
});
