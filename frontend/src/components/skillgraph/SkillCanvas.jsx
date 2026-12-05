import { useEffect, useMemo } from "react";
import {Background,BackgroundVariant,Handle,MarkerType,Panel,
  Position,ReactFlow,ReactFlowProvider,useReactFlow,useViewport,} from "@xyflow/react";
import {
  CheckCircle2,
  Lock,
  Maximize2,
  Unlock,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { calculateCategoryLayout, isMastered, isUnlocked } from "./graphUtils";
import "@xyflow/react/dist/style.css";

function formatDifficulty(level) {
  const value = (level || "BEGINNER").toLowerCase();
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function SkillCardNode({ data, id }) {
  const {
    name,
    difficultyLevel,
    status = "LOCKED",
    selected,
    onNodeSelect,
  } = data;

  const mastered = isMastered(status);
  const unlocked = isUnlocked(status);

  let cardStyle =
    "border border-slate-200 bg-slate-50/80 hover:border-slate-300 hover:bg-white";
  if (selected) {
    cardStyle =
      "border border-violet-600 bg-white ring-2 ring-violet-500/25 shadow-md";
  } else if (mastered) {
    cardStyle =
      "border border-emerald-200 bg-white shadow-xs hover:border-emerald-300 hover:shadow-sm";
  } else if (unlocked) {
    cardStyle =
      "border border-violet-200 bg-white shadow-xs hover:border-violet-300 hover:shadow-sm";
  }

  function renderStatus() {
    if (mastered) {
      return (
        <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-emerald-600">
          <CheckCircle2 className="h-3.5 w-3.5" />
          Mastered
        </span>
      );
    }
    if (unlocked) {
      return (
        <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-violet-600">
          <Unlock className="h-3.5 w-3.5" />
          Unlocked
        </span>
      );
    }
    return (
      <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-slate-400">
        <Lock className="h-3 w-3" />
        Locked
      </span>
    );
  }

  return (
    <div
      onClick={() => onNodeSelect?.(id || data.id)}
      className={`relative flex w-[236px] min-h-[78px] flex-col justify-between rounded-xl px-3.5 py-3 transition-all duration-150 cursor-pointer ${cardStyle}`}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!h-2.5 !w-2.5 !-left-1.5 !border-2 !border-white !bg-slate-300"
      />
      <Handle
        type="source"
        position={Position.Right}
        className="!h-2.5 !w-2.5 !-right-1.5 !border-2 !border-white !bg-slate-300"
      />

      <h4
        className={`line-clamp-2 text-[13px] font-semibold leading-snug ${
          mastered || unlocked || selected ? "text-slate-800" : "text-slate-700"
        }`}
        title={name}
      >
        {name}
      </h4>

      <div className="mt-2.5 flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-slate-400">
          {formatDifficulty(difficultyLevel)}
        </span>
        {renderStatus()}
      </div>
    </div>
  );
}

const nodeTypes = { skillNode: SkillCardNode };

function getFitViewOptions(category, duration) {
  return category === "ALL"
    ? { padding: 0.15, duration }
    : { padding: 0.22, minZoom: 0.7, maxZoom: 1.0, duration };
}

function FitViewWatcher({ category, nodeCount }) {
  const { fitView } = useReactFlow();

  useEffect(() => {
    const timer = setTimeout(() => fitView(getFitViewOptions(category, 350)), 60);
    return () => clearTimeout(timer);
  }, [category, nodeCount, fitView]);

  return null;
}

function FlowControls({ category }) {
  const { zoomIn, zoomOut, fitView } = useReactFlow();
  const { zoom } = useViewport();

  return (
    <Panel position="bottom-right" className="!m-4 !pointer-events-auto">
      <div className="flex items-center gap-1 rounded-full border border-slate-200/90 bg-white/95 px-3 py-1.5 shadow-md backdrop-blur-sm">
        <button onClick={() => zoomOut()} title="Zoom Out" className="flex h-7 w-7 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"><ZoomOut className="h-4 w-4" /></button>
        <span className="min-w-[42px] text-center text-xs font-semibold text-slate-700 select-none">{Math.round((zoom || 1) * 100)}%</span>
        <button onClick={() => zoomIn()} title="Zoom In" className="flex h-7 w-7 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"><ZoomIn className="h-4 w-4" /></button>
        <div className="mx-1 h-4 w-px bg-slate-200" />
        <button onClick={() => fitView(getFitViewOptions(category, 300))} title="Fit to Screen" className="flex h-7 w-7 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"><Maximize2 className="h-3.5 w-3.5" /></button>
      </div>
    </Panel>
  );
}

export default function SkillCanvas({ nodes, edges, category, selectedId, onSelect }) {
  const positions = useMemo(() => calculateCategoryLayout(nodes, edges), [nodes, edges]);
  const positionById = useMemo(
    () => new Map(positions.map((position) => [position.id, position])),
    [positions]
  );
  const flowNodes = useMemo(
    () => nodes.map((node) => ({
      id: node.id,
      type: "skillNode",
      position: positionById.get(node.id) || { x: 0, y: 0 },
      data: { ...node, selected: node.id === selectedId, onNodeSelect: onSelect },
    })),
    [nodes, positionById, selectedId, onSelect]
  );
  const flowEdges = useMemo(
    () => edges.map((edge, index) => {
      const connected = edge.prerequisiteSkillId === selectedId || edge.dependentSkillId === selectedId;
      const color = connected ? "#7c3aed" : "#cbd5e1";
      return {
        id: `e-${edge.prerequisiteSkillId}-${edge.dependentSkillId}-${index}`,
        source: edge.prerequisiteSkillId,
        target: edge.dependentSkillId,
        type: "smoothstep",
        animated: connected,
        style: { stroke: color, strokeWidth: connected ? 2.5 : 2 },
        markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16, color },
      };
    }),
    [edges, selectedId]
  );

  return (
    <div className="skill-flow-wrapper relative h-[620px] w-full overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm">
      <ReactFlowProvider>
        <ReactFlow nodes={flowNodes} edges={flowEdges} nodeTypes={nodeTypes} onNodeClick={(_, node) => onSelect(node.id)} className="light bg-white" style={{ backgroundColor: "#ffffff", colorScheme: "light" }} fitView fitViewOptions={{ padding: 0.2 }} minZoom={0.2} maxZoom={1.8} defaultEdgeOptions={{ type: "smoothstep" }} proOptions={{ hideAttribution: true }}>
          <Background variant={BackgroundVariant.Dots} gap={24} size={1.5} color="#cbd5e1" bgColor="#ffffff" style={{ backgroundColor: "#ffffff" }} />
          <FitViewWatcher category={category} nodeCount={nodes.length} />
          <FlowControls category={category} />
        </ReactFlow>
      </ReactFlowProvider>
    </div>
  );
}
