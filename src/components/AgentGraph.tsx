import React from 'react';
import type { AgentNetworkGraph } from '../engine/oawSpec';

interface AgentGraphProps {
  graph: AgentNetworkGraph;
  activeAgentId?: string | null;
}

export const AgentGraph: React.FC<AgentGraphProps> = ({ graph, activeAgentId }) => {
  const root = graph.agents.find((a) => a.id === graph.front_man) ?? graph.agents[0];
  const specialists = graph.agents.filter((a) => a.id !== root?.id);

  const width = 680;
  const height = 270;
  const rootX = width / 2;
  const rootY = 58;

  const specY = 200;
  const specPositions = specialists.map((agent, idx) => {
    const count = Math.max(1, specialists.length);
    const spacing = Math.min(210, (width - 120) / count);
    const startX = width / 2 - ((count - 1) * spacing) / 2;
    return {
      agent,
      x: startX + idx * spacing,
      y: specY,
    };
  });

  if (!root) return null;

  return (
    <div className="graph-card">
      <div className="graph-caption">
        <span>NEURO SAN TOPOLOGY · {graph.network_id}</span>
        <span>front_man: {graph.front_man}</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="dag-svg" role="img" aria-label="Agent network DAG">
        <defs>
          <marker
            id="arrow-head"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#2563EB" />
          </marker>
        </defs>

        {/* Delegation edges */}
        {specPositions.map(({ agent, x, y }) => {
          const isDelegated = root.delegates_to.includes(agent.id);
          const isActive = activeAgentId === agent.id || activeAgentId === root.id;
          return (
            <line
              key={`edge-${agent.id}`}
              x1={rootX}
              y1={rootY + 28}
              x2={x}
              y2={y - 32}
              stroke={isDelegated ? (isActive ? '#2563EB' : '#94A3B8') : '#EF4444'}
              strokeWidth={isActive ? 2.6 : 1.6}
              strokeDasharray={isDelegated ? undefined : '5 4'}
              markerEnd={isDelegated ? 'url(#arrow-head)' : undefined}
            />
          );
        })}

        {/* Root Front-Man Node */}
        <g transform={`translate(${rootX - 108}, ${rootY - 28})`}>
          <rect
            width={216}
            height={56}
            rx={10}
            fill={activeAgentId === root.id ? '#EFF6FF' : '#111111'}
            stroke={activeAgentId === root.id ? '#2563EB' : '#111111'}
            strokeWidth={2}
          />
          <text
            x={108}
            y={24}
            textAnchor="middle"
            fontSize={12}
            fontWeight={700}
            fill={activeAgentId === root.id ? '#1E3A8A' : '#FFFFFF'}
          >
            {root.id}
          </text>
          <text
            x={108}
            y={42}
            textAnchor="middle"
            fontSize={10.5}
            fill={activeAgentId === root.id ? '#2563EB' : '#A1A1AA'}
          >
            {root.role}
          </text>
        </g>

        {/* Specialist Nodes */}
        {specPositions.map(({ agent, x, y }) => {
          const active = activeAgentId === agent.id;
          const isOrphan = !root.delegates_to.includes(agent.id);
          return (
            <g key={agent.id} transform={`translate(${x - 90}, ${y - 30})`}>
              <rect
                width={180}
                height={62}
                rx={10}
                fill={active ? '#ECFDF5' : '#FFFFFF'}
                stroke={isOrphan ? '#EF4444' : active ? '#059669' : '#CBD5E1'}
                strokeWidth={active || isOrphan ? 2.2 : 1.4}
              />
              <text
                x={90}
                y={22}
                textAnchor="middle"
                fontSize={11.5}
                fontWeight={700}
                fill="#111111"
              >
                {agent.id}
              </text>
              <text x={90} y={38} textAnchor="middle" fontSize={10} fill="#52525B">
                {agent.role}
              </text>
              <text x={90} y={53} textAnchor="middle" fontSize={9.5} fill="#2563EB">
                {agent.tools.join(', ') || 'no tools'}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};
