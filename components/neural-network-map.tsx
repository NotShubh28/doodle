"use client";

import { useMemo, useRef, useState } from "react";
import {
  Maximize2Icon,
  MinusIcon,
  PlusIcon,
  RotateCcwIcon,
  SearchIcon,
  SparklesIcon,
  XIcon,
} from "lucide-react";
import type {
  MemberIntelligenceProfile,
  ResearchLogEntry,
  ServerSocialIntelligenceStore,
  StructuredBehaviouralInsight,
} from "@/lib/discord-reports";

export type NeuralCluster =
  | "hub"
  | "member"
  | "topic"
  | "insight"
  | "subcommunity";

interface NeuralNode {
  id: string;
  label: string;
  cluster: NeuralCluster;
  weight: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  meta: {
    subtitle?: string;
    description?: string;
    tags?: string[];
    stats?: Array<{ label: string; value: string | number }>;
    member?: MemberIntelligenceProfile;
    insight?: StructuredBehaviouralInsight;
    research?: ResearchLogEntry;
    evidence?: string[];
  };
}

interface NeuralEdge {
  id: string;
  source: string;
  target: string;
  weight: number;
  label?: string;
  cluster: NeuralCluster;
}

const CLUSTER_COLORS: Record<
  NeuralCluster,
  { fill: string; glow: string; edge: string; label: string; badge: string }
> = {
  hub: {
    fill: "#ec4899",
    glow: "rgba(236, 72, 153, 0.55)",
    edge: "rgba(236, 72, 153, 0.38)",
    label: "Server Core",
    badge: "bg-pink-500/15 text-pink-400 border-pink-500/30",
  },
  member: {
    fill: "#0ea5e9",
    glow: "rgba(14, 165, 233, 0.55)",
    edge: "rgba(14, 165, 233, 0.36)",
    label: "Members",
    badge: "bg-sky-500/15 text-sky-400 border-sky-500/30",
  },
  topic: {
    fill: "#06b6d4",
    glow: "rgba(6, 182, 212, 0.5)",
    edge: "rgba(6, 182, 212, 0.34)",
    label: "Topics & Themes",
    badge: "bg-cyan-500/15 text-cyan-400 border-cyan-500/30",
  },
  insight: {
    fill: "#f97316",
    glow: "rgba(249, 115, 22, 0.5)",
    edge: "rgba(249, 115, 22, 0.35)",
    label: "AI Insights",
    badge: "bg-orange-500/15 text-orange-400 border-orange-500/30",
  },
  subcommunity: {
    fill: "#22c55e",
    glow: "rgba(34, 197, 94, 0.5)",
    edge: "rgba(34, 197, 94, 0.34)",
    label: "Subcommunities & Traits",
    badge: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
  },
};

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

interface SurveyUserSummary {
  userId?: string;
  username?: string;
  displayName?: string;
  languageTone?: string;
  personalityTraits?: string[];
  psychologyInsights?: string[];
  habitsAndPreferences?: string[];
  socialDynamics?: string[];
  totalVotes?: number;
}

function buildNeuralGraph(
  store: ServerSocialIntelligenceStore,
  surveyData?: {
    detectedVibe?: string;
    users?: Record<string, SurveyUserSummary>;
    recentQuestions?: string[];
  } | null,
  totalMessagesScanned?: number,
  totalReportsGenerated?: number,
): { nodes: NeuralNode[]; edges: NeuralEdge[] } {
  const nodesMap = new Map<string, NeuralNode>();
  const edges: NeuralEdge[] = [];
  const edgeKeys = new Set<string>();

  const addNode = (node: Omit<NeuralNode, "x" | "y" | "vx" | "vy">) => {
    if (nodesMap.has(node.id)) {
      const existing = nodesMap.get(node.id)!;
      existing.weight = Math.max(existing.weight, node.weight);
      return existing;
    }
    const angle = hashSeed(node.id) * Math.PI * 2;
    const radius = node.cluster === "hub" ? 20 : 120 + hashSeed(node.id + "_r") * 190;
    const created: NeuralNode = {
      ...node,
      x: 500 + Math.cos(angle) * radius,
      y: 330 + Math.sin(angle) * radius,
      vx: 0,
      vy: 0,
    };
    nodesMap.set(node.id, created);
    return created;
  };

  const addEdge = (
    source: string,
    target: string,
    weight: number,
    cluster: NeuralCluster,
    label?: string,
  ) => {
    if (source === target) return;
    if (!nodesMap.has(source) || !nodesMap.has(target)) return;
    const key = source < target ? `${source}__${target}` : `${target}__${source}`;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    edges.push({ id: key, source, target, weight, cluster, label });
  };

  const allTimeMessages = Math.max(
    store.groupOverview.totalMessagesAnalyzed,
    totalMessagesScanned ?? 0,
  );
  const allTimeReports = Math.max(
    store.reports.length,
    totalReportsGenerated ?? 0,
  );
  const hubId = `hub:${store.guildId}`;
  addNode({
    id: hubId,
    label: store.guildName || "Server Core",
    cluster: "hub",
    weight: 10,
    meta: {
      subtitle: "Server Intelligence Core",
      description:
        store.groupOverview.summary ||
        store.groupOverview.groupDynamicsSummary ||
        "Central server intelligence hub synthesizing Discord activity, memory, and surveys.",
      tags: surveyData?.detectedVibe ? [`Vibe: ${surveyData.detectedVibe}`] : [],
      stats: [
        { label: "Messages Analyzed", value: allTimeMessages },
        { label: "Active Members", value: Object.keys(store.members).length || store.groupOverview.activeMembersCount },
        { label: "Reports", value: allTimeReports },
        { label: "Research Entries", value: store.researchLog.length },
      ],
    },
  });

  // Members (ALL recorded members, no cap)
  const members = Object.values(store.members)
    .filter((m) => !m.optedOut)
    .sort((a, b) => b.messageCount - a.messageCount);

  const memberByName = new Map<string, MemberIntelligenceProfile>();
  for (const m of members) {
    memberByName.set(m.displayName.toLowerCase(), m);
    memberByName.set(m.username.toLowerCase(), m);
    const mId = `member:${m.userId}`;
    const surveyUser = surveyData?.users?.[m.userId];
    const surveyTags = surveyUser?.personalityTraits?.slice(-3) ?? [];
    addNode({
      id: mId,
      label: m.displayName || m.username,
      cluster: "member",
      weight: Math.min(9, 3 + Math.log2(Math.max(1, m.messageCount))),
      meta: {
        subtitle: `@${m.username} · ${m.participationTrend || "Member"}`,
        description: m.recentContext || "Active server participant.",
        tags: [
          ...m.socialRoles,
          ...m.communicationStyles,
          ...surveyTags,
        ],
        stats: [
          { label: "Messages", value: m.messageCount },
          { label: "Topics", value: m.frequentlyDiscussedTopics.length },
          { label: "Partners", value: m.interactionPartners.length },
          ...(surveyUser?.totalVotes
            ? [{ label: "Survey Votes", value: surveyUser.totalVotes }]
            : []),
        ],
        member: m,
      },
    });
    addEdge(hubId, mId, 2, "hub", "member");
  }

  // Include any Survey-only users not yet in store.members
  if (surveyData?.users) {
    for (const [uid, su] of Object.entries(surveyData.users)) {
      const mId = `member:${su.userId || uid}`;
      if (nodesMap.has(mId)) continue;
      const label = su.displayName || su.username || uid;
      addNode({
        id: mId,
        label,
        cluster: "member",
        weight: 3.5,
        meta: {
          subtitle: `@${su.username || uid} · Survey Participant`,
          description:
            su.psychologyInsights?.slice(-2).join("; ") ||
            su.socialDynamics?.slice(-2).join("; ") ||
            "Recorded via /survey polls.",
          tags: [
            ...(su.personalityTraits ?? []),
            ...(su.habitsAndPreferences ?? []).slice(0, 2),
          ],
          stats: [{ label: "Survey Votes", value: su.totalVotes ?? 0 }],
        },
      });
      addEdge(hubId, mId, 1.8, "hub", "survey");
    }
  }

  // Member-to-member relationships (ALL recorded edges)
  for (const rel of store.relationshipEdges) {
    const sId = `member:${rel.sourceId}`;
    const tId = `member:${rel.targetId}`;
    addEdge(sId, tId, Math.max(1, rel.weight), "member", rel.dynamic);
  }

  // Dominant topics (ALL recorded topics)
  for (const t of store.groupOverview.dominantTopics) {
    const tId = `topic:${t.topic.toLowerCase()}`;
    addNode({
      id: tId,
      label: t.topic,
      cluster: "topic",
      weight: Math.min(7, 2.5 + t.frequency * 0.4),
      meta: {
        subtitle: `Topic · ${t.sentiment} (${t.trend})`,
        description: `Dominant discussion theme with frequency score ${t.frequency}.`,
        tags: [t.sentiment, t.trend].filter(Boolean),
        stats: [{ label: "Frequency", value: t.frequency }],
      },
    });
    addEdge(hubId, tId, 1.5, "topic", t.trend);
  }

  // Link members to ALL their discussed topics
  for (const m of members) {
    const mId = `member:${m.userId}`;
    for (const topic of m.frequentlyDiscussedTopics) {
      const clean = topic.trim();
      if (!clean) continue;
      const tId = `topic:${clean.toLowerCase()}`;
      addNode({
        id: tId,
        label: clean,
        cluster: "topic",
        weight: 2.8,
        meta: {
          subtitle: "Discussed Topic",
          description: `Frequently discussed by ${m.displayName} and peers.`,
        },
      });
      addEdge(mId, tId, 1.2, "topic", "discusses");
    }
  }

  // Subcommunities (ALL recorded subcommunities)
  for (const sub of store.groupOverview.subcommunities) {
    const subId = `sub:${sub.name.toLowerCase()}`;
    addNode({
      id: subId,
      label: sub.name,
      cluster: "subcommunity",
      weight: 4.5,
      meta: {
        subtitle: "Subcommunity Cluster",
        description:
          sub.sharedInterests.length > 0
            ? `Shared interests: ${sub.sharedInterests.join(", ")}`
            : "Observed member subcommunity.",
        tags: sub.sharedInterests,
        stats: [{ label: "Members", value: sub.members.length }],
      },
    });
    addEdge(hubId, subId, 1.5, "subcommunity");
    for (const mName of sub.members) {
      const found = memberByName.get(mName.toLowerCase());
      if (found) {
        addEdge(subId, `member:${found.userId}`, 1.4, "subcommunity", "cluster");
      }
    }
  }

  // Insights across ALL recorded reports (not just reports[0])
  const seenInsightKeys = new Set<string>();
  for (const report of store.reports) {
    for (const ins of report.insights ?? []) {
      const normKey = `${ins.title.toLowerCase().trim()}::${ins.targetMember.toLowerCase().trim()}`;
      if (seenInsightKeys.has(normKey)) continue;
      seenInsightKeys.add(normKey);
      const insId = `insight:${normKey.slice(0, 60)}`;
      addNode({
        id: insId,
        label: ins.title,
        cluster: "insight",
        weight: ins.confidence === "High" ? 5 : 3.5,
        meta: {
          subtitle: `AI Insight · ${ins.confidence} Confidence`,
          description: ins.observation,
          tags: [ins.category.replace(/_/g, " "), ins.targetMember].filter(Boolean),
          evidence: ins.evidence,
          insight: ins,
        },
      });
      addEdge(hubId, insId, 1.4, "insight");
      const target = memberByName.get(ins.targetMember.toLowerCase());
      if (target) {
        addEdge(insId, `member:${target.userId}`, 2, "insight", ins.pattern);
      }
    }

    // Ongoing discussions & inside jokes from all reports
    for (const disc of report.conversationIntelligence?.ongoingDiscussions ?? []) {
      const clean = disc.trim();
      if (!clean) continue;
      const tId = `topic:${clean.toLowerCase().slice(0, 48)}`;
      addNode({
        id: tId,
        label: clean.length > 34 ? `${clean.slice(0, 32)}…` : clean,
        cluster: "topic",
        weight: 3.1,
        meta: {
          subtitle: "Ongoing Discussion",
          description: clean,
        },
      });
      addEdge(hubId, tId, 1.1, "topic", "discussion");
    }
  }

  // ALL Research log discoveries/hypotheses
  for (const r of store.researchLog) {
    const rId = `research:${r.id}`;
    const shortLabel =
      r.statement.length > 34 ? `${r.statement.slice(0, 32)}…` : r.statement;
    addNode({
      id: rId,
      label: shortLabel,
      cluster: "insight",
      weight: r.status === "supported" ? 4.2 : 3,
      meta: {
        subtitle: `Research ${r.type} · ${r.status}`,
        description: r.statement,
        tags: [r.confidence, r.status],
        evidence: r.evidence,
        research: r,
      },
    });
    addEdge(hubId, rId, 1.1, "insight");
  }

  // Run deterministic force-directed layout
  const nodes = Array.from(nodesMap.values());
  const width = 1000;
  const height = 660;
  const cx = width / 2;
  const cy = height / 2;

  for (let iter = 0; iter < 130; iter++) {
    const alpha = 1 - iter / 135;

    // Repulsion between all pairs
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i]!;
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j]!;
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let distSq = dx * dx + dy * dy;
        if (distSq < 1) {
          dx = 1;
          dy = 1;
          distSq = 2;
        }
        const dist = Math.sqrt(distSq);
        const minDist = 68 + (a.weight + b.weight) * 3.5;
        const repulse = (minDist * minDist * 0.45) / distSq;
        const fx = (dx / dist) * repulse * alpha;
        const fy = (dy / dist) * repulse * alpha;
        if (a.cluster !== "hub") {
          a.vx -= fx;
          a.vy -= fy;
        }
        if (b.cluster !== "hub") {
          b.vx += fx;
          b.vy += fy;
        }
      }
    }

    // Spring attraction along edges
    for (const edge of edges) {
      const a = nodesMap.get(edge.source);
      const b = nodesMap.get(edge.target);
      if (!a || !b) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.max(1, Math.sqrt(dx * dx + dy * dy));
      const ideal = edge.source.startsWith("hub:") ? 175 : 125;
      const force = ((dist - ideal) / dist) * 0.08 * alpha;
      if (a.cluster !== "hub") {
        a.vx += dx * force;
        a.vy += dy * force;
      }
      if (b.cluster !== "hub") {
        b.vx -= dx * force;
        b.vy -= dy * force;
      }
    }

    // Center gravity & velocity damping
    for (const n of nodes) {
      if (n.cluster === "hub") {
        n.x = cx;
        n.y = cy;
        continue;
      }
      n.vx += (cx - n.x) * 0.012 * alpha;
      n.vy += (cy - n.y) * 0.012 * alpha;
      n.vx *= 0.82;
      n.vy *= 0.82;
      n.x = Math.max(70, Math.min(width - 70, n.x + n.vx));
      n.y = Math.max(55, Math.min(height - 55, n.y + n.vy));
    }
  }

  return { nodes, edges };
}

function getCurvedEdgePath(
  sx: number,
  sy: number,
  tx: number,
  ty: number,
  seed: string,
): string {
  const mx = (sx + tx) / 2;
  const my = (sy + ty) / 2;
  const dx = tx - sx;
  const dy = ty - sy;
  const len = Math.max(1, Math.sqrt(dx * dx + dy * dy));
  const dir = hashSeed(seed) > 0.5 ? 1 : -1;
  const curveAmount = Math.min(58, len * 0.22) * dir;
  const cpx = mx - (dy / len) * curveAmount;
  const cpy = my + (dx / len) * curveAmount;
  return `M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${cpx.toFixed(1)} ${cpy.toFixed(1)} ${tx.toFixed(1)} ${ty.toFixed(1)}`;
}

export function NeuralNetworkMap({
  store,
  surveyData,
  totalMessagesScanned,
  totalReportsGenerated,
}: {
  store: ServerSocialIntelligenceStore;
  surveyData?: {
    detectedVibe?: string;
    users?: Record<string, SurveyUserSummary>;
    recentQuestions?: string[];
  } | null;
  totalMessagesScanned?: number;
  totalReportsGenerated?: number;
}) {
  const baseGraph = useMemo(
    () =>
      buildNeuralGraph(
        store,
        surveyData,
        totalMessagesScanned,
        totalReportsGenerated,
      ),
    [store, surveyData, totalMessagesScanned, totalReportsGenerated],
  );

  const [positions, setPositions] = useState<
    Record<string, { x: number; y: number }>
  >({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [visibleClusters, setVisibleClusters] = useState<
    Record<NeuralCluster, boolean>
  >({
    hub: true,
    member: true,
    topic: true,
    insight: true,
    subcommunity: true,
  });
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [draggingNodeId, setDraggingNodeId] = useState<string | null>(null);
  const [panning, setPanning] = useState(false);
  const dragStartRef = useRef<{
    clientX: number;
    clientY: number;
    origX: number;
    origY: number;
  } | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const getPos = (node: NeuralNode) =>
    positions[node.id] ?? { x: node.x, y: node.y };

  const activeFocusId = hoveredId ?? selectedId;

  const connectedToFocus = useMemo(() => {
    if (!activeFocusId) return new Set<string>();
    const set = new Set<string>([activeFocusId]);
    for (const e of baseGraph.edges) {
      if (e.source === activeFocusId) set.add(e.target);
      if (e.target === activeFocusId) set.add(e.source);
    }
    return set;
  }, [activeFocusId, baseGraph.edges]);

  const matchingSearchIds = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return null;
    const set = new Set<string>();
    for (const n of baseGraph.nodes) {
      if (
        n.label.toLowerCase().includes(q) ||
        n.meta.subtitle?.toLowerCase().includes(q) ||
        n.meta.tags?.some((t) => t.toLowerCase().includes(q))
      ) {
        set.add(n.id);
      }
    }
    return set;
  }, [searchQuery, baseGraph.nodes]);

  const visibleNodes = useMemo(
    () => baseGraph.nodes.filter((n) => visibleClusters[n.cluster]),
    [baseGraph.nodes, visibleClusters],
  );

  const visibleNodeIds = useMemo(
    () => new Set(visibleNodes.map((n) => n.id)),
    [visibleNodes],
  );

  const visibleEdges = useMemo(
    () =>
      baseGraph.edges.filter(
        (e) => visibleNodeIds.has(e.source) && visibleNodeIds.has(e.target),
      ),
    [baseGraph.edges, visibleNodeIds],
  );

  const nodeById = useMemo(() => {
    const map = new Map<string, NeuralNode>();
    for (const n of baseGraph.nodes) map.set(n.id, n);
    return map;
  }, [baseGraph.nodes]);

  const selectedNode = selectedId ? nodeById.get(selectedId) ?? null : null;

  const selectedConnections = useMemo(() => {
    if (!selectedNode) return [];
    const list: Array<{ node: NeuralNode; relation?: string }> = [];
    for (const e of baseGraph.edges) {
      if (e.source === selectedNode.id) {
        const target = nodeById.get(e.target);
        if (target) list.push({ node: target, relation: e.label });
      } else if (e.target === selectedNode.id) {
        const source = nodeById.get(e.source);
        if (source) list.push({ node: source, relation: e.label });
      }
    }
    return list;
  }, [selectedNode, baseGraph.edges, nodeById]);

  const handleSvgMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (draggingNodeId && dragStartRef.current && svgRef.current) {
      const rect = svgRef.current.getBoundingClientRect();
      const scaleX = 1000 / Math.max(1, rect.width) / zoom;
      const scaleY = 660 / Math.max(1, rect.height) / zoom;
      const dx = (e.clientX - dragStartRef.current.clientX) * scaleX;
      const dy = (e.clientY - dragStartRef.current.clientY) * scaleY;
      setPositions((prev) => ({
        ...prev,
        [draggingNodeId]: {
          x: dragStartRef.current!.origX + dx,
          y: dragStartRef.current!.origY + dy,
        },
      }));
    } else if (panning && dragStartRef.current) {
      const dx = e.clientX - dragStartRef.current.clientX;
      const dy = e.clientY - dragStartRef.current.clientY;
      setPan({
        x: dragStartRef.current.origX + dx,
        y: dragStartRef.current.origY + dy,
      });
    }
  };

  const stopDrag = () => {
    setDraggingNodeId(null);
    setPanning(false);
    dragStartRef.current = null;
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    setZoom((z) => Math.min(2.8, Math.max(0.45, Number((z * factor).toFixed(2)))));
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Main Interactive Neural Canvas */}
      <div
        className={`relative overflow-hidden rounded-2xl border border-white/10 bg-[#04060b] shadow-2xl ${
          selectedNode ? "lg:col-span-8" : "lg:col-span-12"
        }`}
      >
        {/* Top Controls Overlay */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-wrap items-center justify-between gap-2 p-3">
          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
            {(Object.keys(CLUSTER_COLORS) as NeuralCluster[]).map((cluster) => {
              const cfg = CLUSTER_COLORS[cluster];
              const active = visibleClusters[cluster];
              return (
                <button
                  key={cluster}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    setVisibleClusters((prev) => ({
                      ...prev,
                      [cluster]: !prev[cluster],
                    }))
                  }
                  className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium backdrop-blur-md transition ${
                    active
                      ? "border-white/20 bg-black/70 text-white"
                      : "border-white/10 bg-black/40 text-white/40"
                  }`}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{
                      backgroundColor: cfg.fill,
                      opacity: active ? 1 : 0.35,
                    }}
                  />
                  {cfg.label}
                </button>
              );
            })}
          </div>

          <div className="pointer-events-auto flex items-center gap-2">
            <div className="relative">
              <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-white/45" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Find node, member, topic..."
                className="h-7 w-44 rounded-full border border-white/15 bg-black/75 pr-3 pl-8 text-[11px] text-white placeholder:text-white/40 focus:border-pink-500/60 focus:outline-none"
              />
            </div>

            <div
              role="toolbar"
              aria-label="Canvas zoom controls"
              className="flex items-center rounded-full border border-white/15 bg-black/75 p-0.5 text-white/80"
            >
              <button
                type="button"
                title="Zoom Out"
                aria-label="Zoom out"
                onClick={() => setZoom((z) => Math.max(0.45, Number((z - 0.15).toFixed(2))))}
                className="rounded-full p-1 transition-colors hover:bg-white/10"
              >
                <MinusIcon className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <span className="px-1.5 font-mono text-[10px] tabular-nums text-white/60">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                title="Zoom In"
                aria-label="Zoom in"
                onClick={() => setZoom((z) => Math.min(2.8, Number((z + 0.15).toFixed(2))))}
                className="rounded-full p-1 transition-colors hover:bg-white/10"
              >
                <PlusIcon className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                title="Reset View"
                aria-label="Reset view"
                onClick={() => {
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                  setPositions({});
                }}
                className="rounded-full p-1 transition-colors hover:bg-white/10"
              >
                <RotateCcwIcon className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        {/* Bottom Stats Hint */}
        <div className="pointer-events-none absolute bottom-2.5 left-3 z-10 flex items-center gap-3 text-[10px] text-white/45">
          <span>{visibleNodes.length} neural nodes</span>
          <span>•</span>
          <span>{visibleEdges.length} synaptic links</span>
          <span>•</span>
          <span>Click node to inspect · Drag to rearrange · Scroll to zoom</span>
        </div>

        {visibleNodes.length <= 1 ? (
          <div className="flex h-[540px] flex-col items-center justify-center gap-2 p-6 text-center">
            <SparklesIcon className="h-8 w-8 text-pink-400/70" />
            <p className="text-sm font-medium text-white/90">
              Neural Network Map is ready
            </p>
            <p className="max-w-md text-xs text-white/50">
              Click <strong>Run Report Now</strong> in the header to scan server
              messages and populate members, topics, relationships, and AI
              insights into this interactive neural graph.
            </p>
          </div>
        ) : (
          <svg
            ref={svgRef}
            viewBox="0 0 1000 660"
            className={`h-[560px] w-full select-none ${
              panning ? "cursor-grabbing" : "cursor-grab"
            }`}
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) {
                setPanning(true);
                dragStartRef.current = {
                  clientX: e.clientX,
                  clientY: e.clientY,
                  origX: pan.x,
                  origY: pan.y,
                };
              }
            }}
            onMouseMove={handleSvgMouseMove}
            onMouseUp={stopDrag}
            onMouseLeave={stopDrag}
            onWheel={handleWheel}
          >
            <defs>
              <radialGradient id="neural-bg-glow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="rgba(236, 72, 153, 0.14)" />
                <stop offset="50%" stopColor="rgba(14, 165, 233, 0.06)" />
                <stop offset="100%" stopColor="rgba(4, 6, 11, 0)" />
              </radialGradient>
              <filter id="node-glow" x="-50%" y="-50%" width="200%" height="200%">
                <feGaussianBlur stdDeviation="3.5" result="coloredBlur" />
                <feMerge>
                  <feMergeNode in="coloredBlur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            <rect
              width="1000"
              height="660"
              fill="url(#neural-bg-glow)"
              onClick={() => setSelectedId(null)}
            />

            <g
              transform={`translate(${pan.x}, ${pan.y}) translate(500, 330) scale(${zoom}) translate(-500, -330)`}
            >
              {/* Curved Synaptic Edges */}
              {visibleEdges.map((edge) => {
                const sNode = nodeById.get(edge.source);
                const tNode = nodeById.get(edge.target);
                if (!sNode || !tNode) return null;
                const s = getPos(sNode);
                const t = getPos(tNode);
                const isHighlighted =
                  activeFocusId === edge.source || activeFocusId === edge.target;
                const dimmed =
                  (activeFocusId && !isHighlighted) ||
                  (matchingSearchIds &&
                    !matchingSearchIds.has(edge.source) &&
                    !matchingSearchIds.has(edge.target));
                const color = CLUSTER_COLORS[edge.cluster].fill;

                return (
                  <path
                    key={edge.id}
                    d={getCurvedEdgePath(s.x, s.y, t.x, t.y, edge.id)}
                    fill="none"
                    stroke={color}
                    strokeOpacity={isHighlighted ? 0.88 : dimmed ? 0.08 : 0.34}
                    strokeWidth={
                      isHighlighted
                        ? Math.min(3.5, 1.4 + edge.weight * 0.35)
                        : Math.min(2.2, 0.8 + edge.weight * 0.2)
                    }
                    className="transition-opacity duration-200"
                  />
                );
              })}

              {/* Neural Nodes */}
              {visibleNodes.map((node) => {
                const pos = getPos(node);
                const cfg = CLUSTER_COLORS[node.cluster];
                const radius = Math.max(4.5, Math.min(16, 3.2 + node.weight * 1.15));
                const isSelected = selectedId === node.id;
                const isHovered = hoveredId === node.id;
                const isSearchMatch = matchingSearchIds?.has(node.id);
                const dimmed =
                  (activeFocusId && !connectedToFocus.has(node.id)) ||
                  (matchingSearchIds && !isSearchMatch);
                const fontSize = Math.max(9.5, Math.min(15.5, 8.5 + node.weight * 0.65));

                return (
                  <g
                    key={node.id}
                    transform={`translate(${pos.x}, ${pos.y})`}
                    className="cursor-pointer"
                    style={{ opacity: dimmed ? 0.18 : 1 }}
                    onMouseEnter={() => setHoveredId(node.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      setDraggingNodeId(node.id);
                      dragStartRef.current = {
                        clientX: e.clientX,
                        clientY: e.clientY,
                        origX: pos.x,
                        origY: pos.y,
                      };
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedId(isSelected ? null : node.id);
                    }}
                  >
                    {(isSelected || isHovered || node.weight >= 6 || isSearchMatch) && (
                      <circle
                        r={radius + 6}
                        fill={cfg.glow}
                        opacity={isSelected || isSearchMatch ? 0.75 : 0.4}
                      />
                    )}
                    <circle
                      r={isSelected || isHovered ? radius + 2 : radius}
                      fill={cfg.fill}
                      stroke={isSelected ? "#ffffff" : "rgba(255,255,255,0.28)"}
                      strokeWidth={isSelected ? 2 : 0.8}
                      filter={node.weight >= 5 ? "url(#node-glow)" : undefined}
                    />
                    <text
                      x={radius + 5}
                      y={3.5}
                      fontSize={fontSize}
                      fontWeight={node.weight >= 6 || isSelected ? 600 : 400}
                      fill={isSelected || isHovered ? "#ffffff" : "rgba(241,245,249,0.88)"}
                      style={{
                        textShadow: "0 1px 4px rgba(0,0,0,0.95)",
                        pointerEvents: "none",
                      }}
                    >
                      {node.label}
                    </text>
                  </g>
                );
              })}
            </g>
          </svg>
        )}
      </div>

      {/* Node Data Inspector Panel */}
      {selectedNode && (
        <div className="border-border/60 bg-card/60 flex max-h-[560px] flex-col gap-3 overflow-auto rounded-2xl border p-4 backdrop-blur-xs lg:col-span-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span
                className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                  CLUSTER_COLORS[selectedNode.cluster].badge
                }`}
              >
                {CLUSTER_COLORS[selectedNode.cluster].label}
              </span>
              <h3 className="mt-1.5 text-base font-semibold leading-tight">
                {selectedNode.label}
              </h3>
              {selectedNode.meta.subtitle && (
                <p className="text-muted-foreground mt-0.5 text-xs">
                  {selectedNode.meta.subtitle}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSelectedId(null)}
              className="text-muted-foreground hover:text-foreground hover:bg-muted rounded-lg p-1 transition-colors"
              title="Close inspector"
              aria-label="Close inspector"
            >
              <XIcon className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {selectedNode.meta.stats && selectedNode.meta.stats.length > 0 && (
            <div className="grid grid-cols-2 gap-2">
              {selectedNode.meta.stats.map((st) => (
                <div key={st.label} className="bg-muted/40 rounded-lg p-2">
                  <div className="text-muted-foreground text-[10px]">
                    {st.label}
                  </div>
                  <div className="text-sm font-semibold">{st.value}</div>
                </div>
              ))}
            </div>
          )}

          {selectedNode.meta.description && (
            <div className="bg-muted/30 rounded-lg p-3 text-xs leading-relaxed">
              {selectedNode.meta.description}
            </div>
          )}

          {selectedNode.meta.tags && selectedNode.meta.tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {selectedNode.meta.tags.map((tag, i) => (
                <span
                  key={i}
                  className="bg-muted text-muted-foreground rounded-md px-2 py-0.5 text-[10px]"
                >
                  {tag}
                </span>
              ))}
            </div>
          )}

          {selectedNode.meta.member && (
            <div className="space-y-2 border-t pt-2 text-xs">
              {selectedNode.meta.member.temporaryVsConsistent.consistentPatterns
                .length > 0 && (
                <div>
                  <div className="text-muted-foreground mb-1 text-[11px] font-medium">
                    Consistent Patterns
                  </div>
                  <ul className="list-disc space-y-1 pl-4 text-[11px]">
                    {selectedNode.meta.member.temporaryVsConsistent.consistentPatterns.map(
                      (p, i) => (
                        <li key={i}>{p}</li>
                      ),
                    )}
                  </ul>
                </div>
              )}
              {selectedNode.meta.member.userNotes && (
                <div className="rounded-md bg-amber-500/10 p-2 text-[11px]">
                  <strong>Your Notes:</strong> {selectedNode.meta.member.userNotes}
                </div>
              )}
            </div>
          )}

          {selectedNode.meta.evidence && selectedNode.meta.evidence.length > 0 && (
            <div className="space-y-1 border-t pt-2">
              <div className="text-muted-foreground text-[11px] font-medium">
                Observed Evidence
              </div>
              <ul className="list-disc space-y-1 pl-4 text-[11px]">
                {selectedNode.meta.evidence.map((ev, i) => (
                  <li key={i}>{ev}</li>
                ))}
              </ul>
            </div>
          )}

          {selectedConnections.length > 0 && (
            <div className="space-y-1.5 border-t pt-2">
              <div className="text-muted-foreground flex items-center justify-between text-[11px] font-medium">
                <span>Connected Neural Nodes ({selectedConnections.length})</span>
                <Maximize2Icon className="h-3 w-3" />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {selectedConnections.map(({ node, relation }) => (
                  <button
                    key={node.id}
                    type="button"
                    onClick={() => setSelectedId(node.id)}
                    title={relation || node.label}
                    className="border-border bg-muted/40 hover:bg-muted flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] transition"
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: CLUSTER_COLORS[node.cluster].fill }}
                    />
                    <span className="max-w-[140px] truncate">{node.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
