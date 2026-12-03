import { useEffect, useMemo } from "react";
import {Background,BackgroundVariant,Handle,MarkerType,Panel,
  Position,ReactFlow,ReactFlowProvider,useReactFlow,useViewport,} from "@xyflow/react";
import {
  CheckCircle2,
  HelpCircle,
  Lock,
  Maximize2,
  Unlock,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { CATEGORY_THEMES, DEFAULT_THEME, calculateCategoryLayout, isMastered, isUnlocked } from "./graphUtils";
import "@xyflow/react/dist/style.css";

function SkillCardNode({ data, id }) {
  const {
    name,
    categoryName,
    difficultyLevel,
    status = "LOCKED",
    selected,
    onNodeSelect,
  } = data;
  const theme = CATEGORY_THEMES[categoryName] || DEFAULT_THEME;
  const Icon = theme.icon;
  const difficultyClasses = {
    BEGINNER: "text-emerald-700 bg-emerald-50 border-emerald-200/80",
    INTERMEDIATE: "text-amber-700 bg-amber-50 border-amber-200/80",
    ADVANCED: "text-rose-700 bg-rose-50 border-rose-200/80",
  };
  const difficultyClass =
    difficultyClasses[difficultyLevel] || difficultyClasses.INTERMEDIATE;

  function renderStatus() {
    if (isMastered(status)) {
      return (
        <span className="flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
          <CheckCircle2 className="h-3 w-3" /> Done
        </span>
      );
    }
    if (isUnlocked(status)) {
      return (
        <span className="flex items-center gap-1 rounded-md bg-purple-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#7056ED]">
          <Unlock className="h-3 w-3" /> Open
        </span>
      );
    }
    return (
      <span className="flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
        <Lock className="h-3 w-3" /> Locked
      </span>
    );
  }

  return (
    <div
      onClick={() => onNodeSelect?.(id || data.id)}
      className={`group relative flex w-[280px] min-h-[100px] items-stretch rounded-2xl bg-white transition-all duration-150 cursor-pointer ${
        selected
          ? "ring-2 ring-[#7056ED] shadow-xl shadow-purple-500/15 border-transparent scale-[1.02]"
          : "border border-slate-200/90 shadow-[0_4px_16px_rgba(0,0,0,0.04)] hover:shadow-[0_8px_24px_rgba(0,0,0,0.08)] hover:border-slate-300"
      }`}
    >
      <Handle type="target" position={Position.Left} className="!h-3 !w-3 !-left-1.5 !border-2 !border-white !bg-slate-400" />
      <Handle type="source" position={Position.Right} className="!h-3 !w-3 !-right-1.5 !border-2 !border-white !bg-slate-400" />
      <div className={`flex w-14 shrink-0 items-center justify-center rounded-l-2xl ${theme.accent} text-white shadow-inner`}>
        <Icon className="h-6 w-6 drop-shadow-sm" />
      </div>
      <div className="flex flex-1 flex-col justify-between p-3.5">
        <div className="flex items-center justify-between gap-1">
          <span className="truncate text-[10px] font-bold uppercase tracking-wider text-slate-400">{categoryName}</span>
          {renderStatus()}
        </div>
        <h4 className="mt-1 line-clamp-1 text-sm font-bold text-slate-800" title={name}>{name}</h4>
        <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2 text-xs">
          <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${difficultyClass}`}>
            {difficultyLevel || "BEGINNER"}
          </span>
          <span className="flex items-center gap-1 rounded-full bg-purple-50 px-2 py-0.5 text-[10px] font-bold text-[#7056ED] border border-purple-100">
            <HelpCircle className="h-3 w-3" /> 5 Questions
          </span>
        </div>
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
      const color = connected ? "#7056ED" : "#94a3b8";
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
