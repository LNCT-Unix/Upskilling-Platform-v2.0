import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowRight, Map as MapIcon } from "lucide-react";
import { API_BASE_URL } from "../../api/config";
import { clearAuthSession, getAuthToken } from "../../api/auth";
import SkillCanvas from "./SkillCanvas";
import useSkillQuestions from "./useSkillQuestions";
import {
  DEFAULT_TRACK_ID,
  getStatusCounts,
  isLocked,
} from "./graphUtils";

function MessageCard({ title, message, buttonLabel, onClick }) {
  return (
    <div className="flex min-h-[360px] items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow">
        <h3 className="text-lg font-bold text-slate-800">{title}</h3>
        <p className="mt-2 text-sm text-slate-600">{message}</p>
        <button
          onClick={onClick}
          className="mt-6 rounded-full bg-violet-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-violet-700 cursor-pointer"
        >
          {buttonLabel}
        </button>
      </div>
    </div>
  );
}

function StatBadge({ label, value, badge, dot, number }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${badge}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
      {label}
      <strong className={`font-semibold ${number}`}>{value}</strong>
    </span>
  );
}

function GraphHeader({
  nodes,
  categories,
  category,
  onCategoryChange,
  selectedNode,
  onOpenInRoadmap,
  onTakeQuickTest,
  quickTestLoading,
  quickTestError,
}) {
  const { mastered, unlocked } = getStatusCounts(nodes);
  const showQuickTest = Boolean(selectedNode && isLocked(selectedNode.status));

  return (
    <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-800">My Skill Graph</h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <StatBadge label="Total Skills" value={nodes.length} badge="border-slate-200 bg-slate-50 text-slate-600" dot="bg-slate-400" number="text-slate-800" />
          <StatBadge label="Unlocked" value={unlocked} badge="border-violet-200 bg-violet-50 text-violet-700" dot="bg-violet-600" number="text-violet-800" />
          <StatBadge label="Mastered" value={mastered} badge="border-emerald-200 bg-emerald-50 text-emerald-700" dot="bg-emerald-500" number="text-emerald-800" />
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
        <div className="flex items-center gap-2">
          <label htmlFor="skill-category-filter" className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Filter:
          </label>
          <select
            id="skill-category-filter"
            value={category}
            onChange={(event) => onCategoryChange(event.target.value)}
            className="w-64 max-w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 outline-none transition focus:border-violet-500 focus:ring-2 focus:ring-violet-100"
          >
            <option value="ALL">All Categories ({nodes.length})</option>
            {categories.map((name) => {
              const count = nodes.filter((node) => node.categoryName === name).length;
              return <option key={name} value={name}>{name} ({count})</option>;
            })}
          </select>
        </div>

        {selectedNode && (
          <div className="ml-auto flex flex-wrap items-center gap-3">
            <span className="hidden text-xs text-slate-500 sm:inline">
              Selected: <span className="font-semibold text-slate-700">{selectedNode.name}</span>
            </span>
            <button
              type="button"
              onClick={onOpenInRoadmap}
              className="inline-flex items-center gap-2 rounded-full border border-violet-200 bg-violet-50 px-4 py-2 text-sm font-semibold text-violet-700 transition-colors hover:bg-violet-100 cursor-pointer"
            >
              <MapIcon className="h-4 w-4" />
              <span>Open in Roadmap</span>
            </button>
            {showQuickTest && (
              <button
                type="button"
                onClick={onTakeQuickTest}
                disabled={quickTestLoading}
                className="inline-flex items-center gap-2 rounded-full bg-violet-600 px-5 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-violet-700 cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
              >
                {quickTestLoading ? (
                  <>
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                    <span>Loading test...</span>
                  </>
                ) : (
                  <>
                    <span>Take Quick Test</span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            )}
          </div>
        )}
      </div>

      {showQuickTest && quickTestError && (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-700">
          <span>{quickTestError}</span>
          <button
            type="button"
            onClick={onTakeQuickTest}
            className="shrink-0 font-semibold text-rose-800 underline hover:text-rose-900 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}
    </div>
  );
}

export default function SkillGraph({ onStartAssessment }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const skillParam = searchParams.get("skill");
  const [rawNodes, setRawNodes] = useState([]);
  const [rawEdges, setRawEdges] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [selectedCategory, setSelectedCategory] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadGraph = useCallback(async () => {
    const token = getAuthToken();
    if (!token) {
      navigate("/login");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`${API_BASE_URL}/progress/tracks/${DEFAULT_TRACK_ID}/graph`, {
        method: "GET",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        cache: "no-store",
      });
      if (response.status === 401) {
        clearAuthSession();
        navigate("/login");
        return;
      }
      if (!response.ok) throw new Error(`Unable to fetch graph. HTTP ${response.status}`);

      const data = await response.json();
      const nodes = Array.isArray(data.nodes) ? data.nodes : [];
      setRawNodes(nodes);
      setRawEdges(Array.isArray(data.edges) ? data.edges : []);
      setSelectedId((previous) => {
        if (previous && nodes.some((node) => node.id === previous)) return previous;
        if (skillParam) {
          const matched = nodes.find((node) => node.id === skillParam || node.slug === skillParam);
          if (matched) return matched.id;
        }
        return null;
      });
    } catch (err) {
      console.error("Skill graph error:", err);
      setError(err.message || "Failed to load skill graph");
    } finally {
      setLoading(false);
    }
  }, [navigate, skillParam]);

  useEffect(() => { loadGraph(); }, [loadGraph]);

  const categories = [...new Set(rawNodes.map((node) => node.categoryName).filter(Boolean))];
  const visibleNodes = useMemo(
    () => selectedCategory === "ALL" ? rawNodes : rawNodes.filter((node) => node.categoryName === selectedCategory),
    [rawNodes, selectedCategory]
  );
  const visibleEdges = useMemo(() => {
    if (selectedCategory === "ALL") return rawEdges;
    const visibleIds = new Set(visibleNodes.map((node) => node.id));
    return rawEdges.filter((edge) => visibleIds.has(edge.prerequisiteSkillId) && visibleIds.has(edge.dependentSkillId));
  }, [rawEdges, selectedCategory, visibleNodes]);
  const selectedNode = visibleNodes.find((node) => node.id === selectedId) || null;
  const {
    skillId: questionSkillId,
    loading: questionsLoading,
    error: questionsError,
    fetchForSkill,
  } = useSkillQuestions();
  const questionStateMatchesSkill = questionSkillId === selectedNode?.id;

  function handleCategoryChange(nextCategory) {
    setSelectedCategory(nextCategory);
    if (nextCategory !== "ALL" && selectedNode?.categoryName !== nextCategory) {
      setSelectedId(null);
    }
  }

  function handleOpenInRoadmap() {
    if (!selectedNode) return;
    const params = new URLSearchParams();
    if (selectedNode.roadmapCategoryId != null) {
      params.set("category", String(selectedNode.roadmapCategoryId));
    }
    if (selectedNode.roadmapStepId != null) {
      params.set("step", String(selectedNode.roadmapStepId));
    }
    const query = params.toString();
    navigate(query ? `/roadmap?${query}` : "/roadmap");
  }

  async function handleTakeQuickTest() {
    if (!selectedNode || !isLocked(selectedNode.status) || questionsLoading) return;
    try {
      if (onStartAssessment) {
        onStartAssessment(selectedNode);
        return;
      }
      const quickTestQuestions = await fetchForSkill(selectedNode);
      navigate(`/milestone-assessment/${encodeURIComponent(selectedNode.id)}`, {
        state: { quickTestQuestions, skillName: selectedNode.name },
      });
    } catch {
      // useSkillQuestions exposes the error message for inline display.
    }
  }

  if (loading) {
    return <div className="flex min-h-[400px] flex-col items-center justify-center gap-3"><div className="h-9 w-9 animate-spin rounded-full border-3 border-violet-600 border-t-transparent" /><p className="text-sm font-medium text-slate-500">Loading your skill graph...</p></div>;
  }
  if (error) {
    return <MessageCard title="Could Not Load Graph" message={error} buttonLabel="Retry" onClick={loadGraph} />;
  }
  if (!rawNodes.length) {
    return <MessageCard title="No Skills Found" message="No skills are available for this learning track." buttonLabel="Dashboard" onClick={() => navigate("/dashboard")} />;
  }

  return (
    <div className="flex flex-col gap-6">
      <style>{`.skill-flow-wrapper .react-flow { background-color: #ffffff !important; color-scheme: light !important; --xy-background-color: #ffffff !important; --xy-background-color-default: #ffffff !important; --xy-edge-stroke-default: #cbd5e1 !important; }.skill-flow-wrapper .react-flow__background { background-color: #ffffff !important; }`}</style>
      <GraphHeader
        nodes={rawNodes}
        categories={categories}
        category={selectedCategory}
        onCategoryChange={handleCategoryChange}
        selectedNode={selectedNode}
        onOpenInRoadmap={handleOpenInRoadmap}
        onTakeQuickTest={handleTakeQuickTest}
        quickTestLoading={questionStateMatchesSkill && questionsLoading}
        quickTestError={questionStateMatchesSkill ? questionsError : null}
      />
      <SkillCanvas nodes={visibleNodes} edges={visibleEdges} category={selectedCategory} selectedId={selectedNode?.id} onSelect={setSelectedId} />
    </div>
  );
}