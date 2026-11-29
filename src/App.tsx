import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  Globe,
  KeyRound,
  Play,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  XCircle,
} from 'lucide-react';
import {
  auditOpenAgenticSite,
  runDeterministicAgentTrace,
  type AgentManifest,
  type AgentNetworkGraph,
  type AgentTraceStep,
} from './engine/oawSpec';
import { AgentGraph } from './components/AgentGraph';

const SAMPLE_INSECURE_MANIFEST: AgentManifest = {
  spec_version: 'oaw-mvp-1.0',
  brand: {
    name: 'LegacyShop Agents',
    organization: 'LegacyShop Inc.',
    jurisdiction: 'US',
  },
  llm_router: {
    mode: 'server-proxy',
    browser_execution: false,
  },
  peer_policy: {
    default_action: 'allow',
    require_https: false,
    max_hop_depth: 12,
  },
  allowed_peers: ['*', 'http://staging.legacyshop.internal'],
  networks: [
    {
      id: 'checkout-mesh',
      name: 'Checkout Mesh',
      front_man: 'router',
      config_path: './networks/checkout.network.json',
    },
  ],
};

const SAMPLE_CYCLIC_GRAPH: AgentNetworkGraph = {
  network_id: 'checkout-mesh',
  front_man: 'router',
  agents: [
    {
      id: 'router',
      role: 'Front-Man',
      instructions: 'Route checkout queries',
      tools: ['lookup_cart'],
      delegates_to: ['pricing_agent'],
    },
    {
      id: 'pricing_agent',
      role: 'Pricing Specialist',
      instructions: 'Calculate discount',
      tools: ['apply_coupon'],
      delegates_to: ['router'], // intentional cycle
    },
    {
      id: 'forgotten_agent',
      role: 'Unreachable Orphan',
      instructions: 'Legacy inventory checker',
      tools: ['check_stock'],
      delegates_to: [],
    },
  ],
};

export const App: React.FC = () => {
  const [targetUrl, setTargetUrl] = useState<string>(
    typeof window !== 'undefined' ? window.location.origin + window.location.pathname : ''
  );
  const [manifestText, setManifestText] = useState<string>('');
  const [network, setNetwork] = useState<AgentNetworkGraph | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [fetchStatus, setFetchStatus] = useState<string>('Loaded live self-manifest (./agent-manifest.json)');

  // Multi-agent trace runner state
  const [traceSteps, setTraceSteps] = useState<AgentTraceStep[]>([]);
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null);
  const [runningTrace, setRunningTrace] = useState(false);

  // Optional BYOK browser LLM summary
  const [byokEndpoint, setByokEndpoint] = useState('https://api.openai.com/v1/chat/completions');
  const [byokModel, setByokModel] = useState('gpt-4o-mini');
  const [byokKey, setByokKey] = useState('');
  const [llmVerdict, setLlmVerdict] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const loadSelfManifest = async () => {
    try {
      const [mRes, nRes] = await Promise.all([
        fetch('./agent-manifest.json'),
        fetch('./networks/audit-council.network.json'),
      ]);
      const mJson = (await mRes.json()) as AgentManifest;
      const nJson = (await nRes.json()) as AgentNetworkGraph;
      setManifestText(JSON.stringify(mJson, null, 2));
      setNetwork(nJson);
      setParseError(null);
      setFetchStatus('Loaded live ./agent-manifest.json & ./networks/audit-council.network.json');
    } catch {
      setFetchStatus('Could not load local manifest files.');
    }
  };

  useEffect(() => {
    void loadSelfManifest();
  }, []);

  const parsedManifest: AgentManifest | null = useMemo(() => {
    if (!manifestText.trim()) return null;
    try {
      const obj = JSON.parse(manifestText) as AgentManifest;
      setParseError(null);
      return obj;
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Invalid JSON');
      return null;
    }
  }, [manifestText]);

  const report = useMemo(() => {
    if (!parsedManifest) return null;
    return auditOpenAgenticSite(parsedManifest, network);
  }, [parsedManifest, network]);

  const handleFetchRemote = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = targetUrl.trim().replace(/\/+$/, '');
    if (!cleaned) return;
    const manifestUrl = cleaned.endsWith('.json') ? cleaned : `${cleaned}/agent-manifest.json`;
    setFetchStatus(`Fetching ${manifestUrl}...`);
    try {
      const res = await fetch(manifestUrl);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as AgentManifest;
      setManifestText(JSON.stringify(json, null, 2));

      // Attempt to resolve first network config_path if relative or absolute
      const netPath = json.networks?.[0]?.config_path;
      if (netPath) {
        const resolved = new URL(netPath, manifestUrl).toString();
        const nRes = await fetch(resolved);
        if (nRes.ok) {
          setNetwork((await nRes.json()) as AgentNetworkGraph);
        } else {
          setNetwork(null);
        }
      } else {
        setNetwork(null);
      }
      setFetchStatus(`Fetched live manifest from ${manifestUrl}`);
    } catch (err) {
      setFetchStatus(
        `Fetch failed (${err instanceof Error ? err.message : 'CORS/Network error'}) — paste manifest JSON below to audit offline.`
      );
    }
  };

  const handleRunCouncil = async () => {
    if (!parsedManifest || runningTrace) return;
    setRunningTrace(true);
    setTraceSteps([]);
    setLlmVerdict(null);

    const { steps, report: finalReport } = runDeterministicAgentTrace(parsedManifest, network);

    for (const step of steps) {
      setActiveAgentId(step.agentId);
      await new Promise((r) => window.setTimeout(r, 260));
      setTraceSteps((prev) => [...prev, step]);
    }
    setActiveAgentId(null);

    // Optional BYOK browser-direct LLM executive remediation (zero server proxy!)
    if (byokKey.trim()) {
      try {
        const resp = await fetch(byokEndpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${byokKey.trim()}`,
          },
          body: JSON.stringify({
            model: byokModel,
            messages: [
              {
                role: 'system',
                content:
                  'You are an Open Agentic Web security auditor. Give a concise 3-bullet remediation summary.',
              },
              {
                role: 'user',
                content: JSON.stringify(finalReport),
              },
            ],
            max_tokens: 180,
          }),
        });
        if (resp.ok) {
          const data = await resp.json();
          const content = data?.choices?.[0]?.message?.content;
          if (typeof content === 'string') {
            setLlmVerdict(content.trim());
          }
        } else {
          setLlmVerdict(`BYOK endpoint returned HTTP ${resp.status}.`);
        }
      } catch (err) {
        setLlmVerdict(`BYOK request failed: ${err instanceof Error ? err.message : 'Network error'}`);
      }
    }

    setRunningTrace(false);
  };

  const handleDownloadManifest = () => {
    if (!manifestText.trim()) return;
    const blob = new Blob([manifestText], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'agent-manifest.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleCopyManifest = async () => {
    try {
      await navigator.clipboard.writeText(manifestText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="oaw-shell">
      <header className="oaw-header">
        <div className="brand">
          <div className="brand-dot" />
          <div>
            <h1>MeshAudit</h1>
            <p>Open Agentic Web (OAW) Compliance Inspector &amp; Browser DAG Runtime</p>
          </div>
        </div>
        <div className="header-badges">
          <a href="./agent-manifest.json" target="_blank" rel="noreferrer" className="spec-pill">
            agent-manifest.json
          </a>
          <a
            href="./networks/audit-council.network.json"
            target="_blank"
            rel="noreferrer"
            className="spec-pill"
          >
            audit-council.network.json
          </a>
        </div>
      </header>

      {/* URL / Preset Bar */}
      <section className="toolbar-card">
        <form className="url-form" onSubmit={handleFetchRemote}>
          <div className="url-input-wrap">
            <Globe size={16} className="url-icon" />
            <input
              type="text"
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
              placeholder="https://example.com (fetches /agent-manifest.json)"
            />
          </div>
          <button type="submit" className="btn-ink">
            Fetch &amp; Audit
          </button>
        </form>

        <div className="preset-row">
          <span className="preset-label">Presets:</span>
          <button type="button" className="btn-chip" onClick={() => void loadSelfManifest()}>
            Self-Audit (Compliant 100/100)
          </button>
          <button
            type="button"
            className="btn-chip warn"
            onClick={() => {
              setManifestText(JSON.stringify(SAMPLE_INSECURE_MANIFEST, null, 2));
              setNetwork(SAMPLE_CYCLIC_GRAPH);
              setFetchStatus('Loaded insecure wildcard + cyclic DAG sample for inspection.');
            }}
          >
            Insecure Wildcard + Cyclic DAG
          </button>
          <span className="status-text">{fetchStatus}</span>
        </div>
      </section>

      {/* Main Two-Column Grid */}
      <main className="oaw-grid">
        {/* Left: Manifest Editor + BYOK Runner */}
        <section className="col-stack">
          <div className="card">
            <div className="card-head">
              <h2>
                <Terminal size={15} /> agent-manifest.json
              </h2>
              <div className="head-actions">
                <button type="button" className="btn-mini" onClick={handleCopyManifest}>
                  <Copy size={13} /> {copied ? 'Copied' : 'Copy'}
                </button>
                <button type="button" className="btn-mini" onClick={handleDownloadManifest}>
                  <Download size={13} /> Export
                </button>
              </div>
            </div>
            <textarea
              className="json-editor"
              value={manifestText}
              onChange={(e) => setManifestText(e.target.value)}
              spellCheck={false}
            />
            {parseError && <div className="error-bar">JSON Syntax Error: {parseError}</div>}
          </div>

          <div className="card">
            <div className="card-head">
              <h2>
                <KeyRound size={15} /> Browser BYOK LLM Router (Optional)
              </h2>
              <span className="muted-tag">Zero server cost · stays in browser</span>
            </div>
            <div className="byok-grid">
              <input
                type="text"
                value={byokEndpoint}
                onChange={(e) => setByokEndpoint(e.target.value)}
                placeholder="OpenAI-compatible endpoint"
              />
              <input
                type="text"
                value={byokModel}
                onChange={(e) => setByokModel(e.target.value)}
                placeholder="Model name"
              />
              <input
                type="password"
                value={byokKey}
                onChange={(e) => setByokKey(e.target.value)}
                placeholder="Optional API Key (leave empty for local deterministic council)"
              />
            </div>
          </div>
        </section>

        {/* Right: Compliance Score, SVG DAG, Multi-Agent Trace */}
        <section className="col-stack">
          {report && (
            <div className="card score-card">
              <div className="score-top">
                <div className={`grade-badge grade-${report.grade}`}>
                  <span>{report.grade}</span>
                </div>
                <div className="score-meta">
                  <div className="score-num">
                    {report.score}
                    <small>/100</small>
                  </div>
                  <p>
                    {report.score >= 90
                      ? 'Ready for NANDA federated discovery & cross-domain peer handshakes.'
                      : 'Compliance or security guardrails require attention before federation.'}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={runningTrace}
                  onClick={() => void handleRunCouncil()}
                >
                  <Play size={14} /> {runningTrace ? 'Running Council...' : 'Run Agent Council'}
                </button>
              </div>

              <div className="checks-list">
                {report.checks.map((chk) => (
                  <div key={chk.id} className={`check-row sev-${chk.severity}`}>
                    <div className="check-icon">
                      {chk.severity === 'pass' ? (
                        <CheckCircle2 size={16} />
                      ) : chk.severity === 'warn' ? (
                        <AlertTriangle size={16} />
                      ) : (
                        <XCircle size={16} />
                      )}
                    </div>
                    <div className="check-body">
                      <div className="check-title">
                        <strong>{chk.title}</strong>
                        <span className="cat-tag">{chk.category}</span>
                      </div>
                      <p>{chk.detail}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {network && <AgentGraph graph={network} activeAgentId={activeAgentId} />}

          {traceSteps.length > 0 && (
            <div className="card">
              <div className="card-head">
                <h2>
                  <Activity size={15} /> Live Multi-Agent Execution Trace
                </h2>
                <span className="muted-tag">{traceSteps.length} hops completed</span>
              </div>
              <div className="trace-list">
                {traceSteps.map((st) => (
                  <div key={st.id} className="trace-row">
                    <div className={`trace-badge st-${st.status}`}>
                      {st.status === 'ok' ? <ShieldCheck size={13} /> : <ShieldAlert size={13} />}
                      {st.agentId}
                    </div>
                    <div className="trace-msg">
                      <code>{st.toolUsed}()</code> — {st.summary}
                    </div>
                    <span className="trace-ms">{st.latencyMs}ms</span>
                  </div>
                ))}
              </div>
              {llmVerdict && (
                <div className="llm-verdict">
                  <strong>BYOK Executive Summary:</strong>
                  <p>{llmVerdict}</p>
                </div>
              )}
            </div>
          )}
        </section>
      </main>
    </div>
  );
};

export default App;
