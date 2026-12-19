import { useMemo, useState } from 'react';
import { handleTabListKeyDown } from '../../lib/tabNavigation';
import { EntityKind, EntityRef, MemoryRecord } from '../../types/mindora';

interface MemoryGraphCanvasProps {
  memories: MemoryRecord[];
}

const KIND_COLOR: Record<EntityKind, string> = {
  project: '#B85D3B',
  goal: '#6E7D5B',
  person: '#5A3418',
  decision: '#C98A2C',
  event: '#7D6A58',
};

const KIND_LABELS: Array<{ id: 'all' | EntityKind; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'project', label: 'Projects' },
  { id: 'goal', label: 'Goals' },
  { id: 'person', label: 'People' },
  { id: 'decision', label: 'Decisions' },
  { id: 'event', label: 'Events' },
];

const SVG_WIDTH = 560;
const SVG_HEIGHT = 360;
const CENTER_X = 280;
const CENTER_Y = 180;

function truncateLabel(label: string, maxLen = 18): string {
  if (label.length <= maxLen) return label;
  return `${label.slice(0, maxLen - 1)}…`;
}

export function MemoryGraphCanvas({ memories }: MemoryGraphCanvasProps) {
  const [filterKind, setFilterKind] = useState<'all' | EntityKind>('all');
  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(null);
  const [focusedEntityId, setFocusedEntityId] = useState<string | null>(null);

  const uniqueEntities = useMemo(() => {
    const map = new Map<string, { entity: EntityRef; count: number }>();
    for (const mem of memories) {
      for (const ent of mem.entities) {
        const key = ent.label.trim().toLowerCase();
        if (!key) continue;
        const existing = map.get(key);
        if (existing) {
          existing.count += 1;
        } else {
          map.set(key, { entity: ent, count: 1 });
        }
      }
    }
    const all = Array.from(map.values());
    return filterKind === 'all'
      ? all
      : all.filter((item) => item.entity.kind === filterKind);
  }, [memories, filterKind]);

  const activeEntity =
    uniqueEntities.find((u) => u.entity.id === selectedEntityId)?.entity ??
    uniqueEntities[0]?.entity ??
    null;

  const connectedMemories = useMemo(() => {
    if (!activeEntity) return [];
    const targetKey = activeEntity.label.trim().toLowerCase();
    return memories.filter((m) =>
      m.entities.some((e) => e.label.trim().toLowerCase() === targetKey)
    );
  }, [memories, activeEntity]);

  const positionedNodes = useMemo(() => {
    const total = uniqueEntities.length || 1;
    return uniqueEntities.map((item, index) => {
      const angle = (index / total) * Math.PI * 2 - Math.PI / 2;
      const useStaggeredRing = total > 6 && index % 2 === 1;
      const radiusX = total > 6 ? (useStaggeredRing ? 140 : 182) : 150;
      const radiusY = total > 6 ? (useStaggeredRing ? 82 : 112) : 96;
      const isTopHalf = Math.sin(angle) < -0.15;
      return {
        ...item,
        key: item.entity.label.trim().toLowerCase(),
        x: Math.round(CENTER_X + Math.cos(angle) * radiusX),
        y: Math.round(CENTER_Y + Math.sin(angle) * radiusY),
        labelYOffset: isTopHalf ? -22 : 28,
      };
    });
  }, [uniqueEntities]);

  const coOccurrenceEdges = useMemo(() => {
    const nodeByKey = new Map(positionedNodes.map((n) => [n.key, n]));
    const edgeSet = new Set<string>();
    const edges: Array<{
      id: string;
      from: (typeof positionedNodes)[number];
      to: (typeof positionedNodes)[number];
    }> = [];

    for (const mem of memories) {
      const keys = Array.from(
        new Set(
          mem.entities
            .map((e) => e.label.trim().toLowerCase())
            .filter((k) => nodeByKey.has(k))
        )
      );
      for (let i = 0; i < keys.length; i++) {
        for (let j = i + 1; j < keys.length; j++) {
          const [aKey, bKey] = keys[i] < keys[j] ? [keys[i], keys[j]] : [keys[j], keys[i]];
          const edgeId = `${aKey}::${bKey}`;
          if (edgeSet.has(edgeId)) continue;
          edgeSet.add(edgeId);
          const from = nodeByKey.get(aKey);
          const to = nodeByKey.get(bKey);
          if (from && to) {
            edges.push({ id: edgeId, from, to });
          }
        }
      }
    }
    return edges;
  }, [memories, positionedNodes]);

  const handleFilterChange = (kind: 'all' | EntityKind) => {
    setFilterKind(kind);
    setSelectedEntityId(null);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Filter graph by entity type"
          className="flex flex-wrap items-center gap-1 rounded-full border border-[#5A3418]/18 bg-[#F4E9CF] p-1"
        >
          {KIND_LABELS.map((tab, idx) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={filterKind === tab.id}
              onClick={() => handleFilterChange(tab.id)}
              onKeyDown={(e) =>
                handleTabListKeyDown(
                  e,
                  KIND_LABELS.map((k) => k.id),
                  idx,
                  handleFilterChange
                )
              }
              className={`rounded-full px-3 py-1 font-mono text-xs font-medium transition-colors ${
                filterKind === tab.id
                  ? 'bg-[#5A3418] text-[#FBF4E2]'
                  : 'text-[#5A3418] hover:bg-[#5A3418]/10'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-[#2A1C12]/75">
          {(['project', 'goal', 'person', 'decision', 'event'] as EntityKind[]).map((kind) => (
            <span key={kind} className="inline-flex items-center gap-1.5 font-mono text-[11px] capitalize">
              <span
                className="inline-block h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: KIND_COLOR[kind] }}
              />
              {kind}
            </span>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-[#5A3418]/18 bg-[#F4E9CF]/75 p-3 lg:col-span-7">
          {positionedNodes.length === 0 ? (
            <div className="flex h-[340px] items-center justify-center px-4 text-center text-sm text-[#2A1C12]/70">
              No entities match this filter. Switch filter or capture a new thought.
            </div>
          ) : (
            <svg
              viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
              className="h-[340px] w-full"
              role="img"
              aria-label="Personal Memory Graph connecting your context entities"
              data-testid="memory-graph-svg"
            >
              {/* Hub Spokes */}
              {positionedNodes.map((node) => {
                const isSelected = activeEntity?.id === node.entity.id;
                return (
                  <line
                    key={`edge-${node.entity.id}`}
                    x1={CENTER_X}
                    y1={CENTER_Y}
                    x2={node.x}
                    y2={node.y}
                    stroke={isSelected ? '#5A3418' : 'rgba(90, 52, 24, 0.22)'}
                    strokeWidth={isSelected ? 1.75 : 1}
                    strokeDasharray={isSelected ? undefined : '3 3'}
                  />
                );
              })}

              {/* Co-occurrence Edges Between Entities */}
              {coOccurrenceEdges.map((edge) => {
                const isHighlighted =
                  activeEntity?.id === edge.from.entity.id ||
                  activeEntity?.id === edge.to.entity.id;
                return (
                  <line
                    key={edge.id}
                    x1={edge.from.x}
                    y1={edge.from.y}
                    x2={edge.to.x}
                    y2={edge.to.y}
                    stroke={isHighlighted ? '#B8893E' : 'rgba(90, 52, 24, 0.28)'}
                    strokeWidth={isHighlighted ? 2.25 : 1.25}
                  />
                );
              })}

              {/* Center Hub */}
              <g>
                <circle
                  cx={CENTER_X}
                  cy={CENTER_Y}
                  r={31}
                  fill="#FBF4E2"
                  stroke="#5A3418"
                  strokeOpacity={0.8}
                  strokeWidth={1.75}
                />
                <text
                  x={CENTER_X}
                  y={CENTER_Y - 3}
                  textAnchor="middle"
                  fill="#5A3418"
                  fontSize="11"
                  fontWeight="600"
                >
                  Your
                </text>
                <text
                  x={CENTER_X}
                  y={CENTER_Y + 11}
                  textAnchor="middle"
                  fill="#7D6A58"
                  fontSize="10"
                >
                  Context
                </text>
              </g>

              {/* Entity Nodes */}
              {positionedNodes.map((node) => {
                const isSelected = activeEntity?.id === node.entity.id;
                const isFocused = focusedEntityId === node.entity.id;
                const fill = KIND_COLOR[node.entity.kind];
                return (
                  <g
                    key={node.entity.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`Inspect ${node.entity.label} (${node.count} links)`}
                    className="cursor-pointer focus:outline-none"
                    onClick={() => setSelectedEntityId(node.entity.id)}
                    onFocus={() => setFocusedEntityId(node.entity.id)}
                    onBlur={() => setFocusedEntityId((prev) => (prev === node.entity.id ? null : prev))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedEntityId(node.entity.id);
                      }
                    }}
                  >
                    <title>{`${node.entity.label} (${node.entity.kind}, ${node.count} record${node.count === 1 ? '' : 's'})`}</title>
                    {isFocused && (
                      <circle
                        cx={node.x}
                        cy={node.y}
                        r={isSelected ? 22 : 18}
                        fill="none"
                        stroke="#5A3418"
                        strokeWidth={1.5}
                        strokeDasharray="3 2"
                      />
                    )}
                    <circle
                      cx={node.x}
                      cy={node.y}
                      r={isSelected ? 17 : 13}
                      fill={isSelected ? '#F3B562' : '#FBF4E2'}
                      stroke={fill}
                      strokeWidth={isSelected ? 2.5 : 1.9}
                    />
                    <text
                      x={node.x}
                      y={node.y + 4}
                      textAnchor="middle"
                      fill="#2A1C12"
                      fontSize="10"
                      fontWeight="600"
                    >
                      {node.count}
                    </text>
                    <text
                      x={node.x}
                      y={node.y + node.labelYOffset}
                      textAnchor="middle"
                      fill={isSelected ? '#5A3418' : '#2A1C12'}
                      fontSize="11"
                      fontWeight={isSelected ? '700' : '500'}
                      stroke="#F4E9CF"
                      strokeWidth={3.5}
                      style={{ paintOrder: 'stroke' }}
                    >
                      {truncateLabel(node.entity.label)}
                    </text>
                  </g>
                );
              })}
            </svg>
          )}
        </div>

        <div className="rounded-2xl border border-[#5A3418]/18 bg-[#F4E9CF]/55 p-5 lg:col-span-5 flex flex-col justify-between">
          {activeEntity ? (
            <div>
              <div className="flex items-center justify-between border-b border-[#5A3418]/15 pb-3">
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#B8893E]">
                    {activeEntity.kind} Entity
                  </p>
                  <h4 className="font-serif-editorial text-xl font-medium text-[#5A3418]">
                    {activeEntity.label}
                  </h4>
                </div>
                <span className="rounded-full bg-[#F1D58A] px-2.5 py-0.5 font-mono text-xs text-[#2A1C12] tabular-nums">
                  {connectedMemories.length} link{connectedMemories.length === 1 ? '' : 's'}
                </span>
              </div>

              <ul className="mt-4 max-h-[245px] space-y-3 overflow-y-auto pr-1">
                {connectedMemories.map((mem) => (
                  <li
                    key={mem.id}
                    className="rounded-xl border border-[#5A3418]/15 bg-[#FBF4E2] p-3"
                  >
                    <div className="flex items-center justify-between font-mono text-[11px] text-[#5A3418]/75">
                      <span className="capitalize">{mem.category}</span>
                      <span className="tabular-nums">{mem.createdAt}</span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#2A1C12]">
                      {mem.content}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-sm text-[#2A1C12]/70">
              Select a node in the graph to inspect connected memories.
            </p>
          )}

          <p className="mt-4 border-t border-[#5A3418]/15 pt-3 text-[11px] text-[#2A1C12]/65">
            Click any entity node on the graph or switch category filters above. Dashed hub spokes and solid lines show shared records.
          </p>
        </div>
      </div>
    </div>
  );
}
