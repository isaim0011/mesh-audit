# MeshAudit — Open Agentic Web Inspector & Browser Agent Runtime

**MeshAudit** is a spec-compliant Open Agentic Website and browser-native compliance auditor built for the **Open Agentic Web Challenge**.

Live Demo: `https://isaim0011.github.io/mesh-audit/`

## What It Does
1. **Self-Compliant Open Agentic Website:** Exposes [`/agent-manifest.json`](./public/agent-manifest.json) and [`/networks/audit-council.network.json`](./public/networks/audit-council.network.json) with BYOK `llm_router`, default-deny `peer_policy`, HTTPS `allowed_peers`, and Neuro SAN agent topology.
2. **Live OAW Spec Auditor:** Fetches and scores any website's `agent-manifest.json` and `.network.json` (0–100 Grade A–F) across identity, BYOK routing, peer security (wildcard/HTTP detection), and DAG integrity.
3. **Neuro SAN DAG Analyzer & Visualizer:** Runs 3-color DFS cycle detection and reachability analysis from `front_man`, highlighting delegation loops and orphan agents in a live SVG topology graph.
4. **Browser-Native Multi-Agent Council (BYOK + Local Mode):** Executes the 4-agent `audit-council` graph directly in the browser with zero server backend, supporting both instant deterministic execution and optional Bring-Your-Own-Key (BYOK) OpenAI-compatible endpoints.

## Run Locally
```bash
npm install
npm run dev
```

## Test & Build
```bash
npm run typecheck
npm test
npm run build
```
