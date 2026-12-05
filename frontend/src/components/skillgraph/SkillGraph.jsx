import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { API_BASE_URL } from "../../api/config";
import { clearAuthSession, getAuthToken } from "../../api/auth";
import SkillCanvas from "./SkillCanvas";
import useSkillQuestions from "./useSkillQuestions";
import {
  DEFAULT_TRACK_ID,
  getStatusCounts,
  isLocked,
} from "./graphUtils";

function EmptyState({ onDashboard }) {
  return (
    <div className="flex min-h-[360px] items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow">
        <h3 className="text-lg font-bold text-slate-800">No Skills Found</h3>
        <p className="mt-2 text-sm text-slate-600">
          No skills are available for this learning track.
        </p>
        <button
          onClick={onDashboard}
          className="mt-6 rounded-full bg-violet-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-violet-700 cursor-pointer"
        >
          Dashboard
        </button>
      </div>
    </div>
  );
}

function GraphError({ error, onRetry }) {
  return (
    <div className="flex min-h-[360px] items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow">
        <h3 className="text-lg font-bold text-slate-800">Could Not Load Graph</h3>
        <p className="mt-2 text-sm text-slate-600">{error}</p>
        <button
          onClick={onRetry}
          className="mt-6 rounded-full bg-violet-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-violet-700 cursor-pointer"
        >
          Retry
        </button>
      </div>
    </div>
  );
}

function GraphHeader({
  nodes,
  categories,
  category,
  onCategoryChange,
  selectedNode,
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
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-600">
            <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
            Total Skills
            <strong className="font-semibold text-slate-800">{nodes.length}</strong>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-200 bg-violet-50 px-3 py-1 text-xs font-medium text-violet-700">
            <span className="h-1.5 w-1.5 rounded-full bg-violet-600" />
            Unlocked
            <strong className="font-semibold text-violet-800">{unlocked}</strong>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            Mastered
            <strong className="font-semibold text-emerald-800">{mastered}</strong>
          </span>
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

        {showQuickTest && (
          <div className="ml-auto flex items-center gap-3">
            <span className="hidden text-xs text-slate-500 sm:inline">
              Selected: <span className="font-semibold text-slate-700">{selectedNode.name}</span>
            </span>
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
      setSelectedId((previous) =>
        previous && nodes.some((node) => node.id === previous) ? previous : null
      );
    } catch (err) {
      console.error("Skill graph error:", err);
      setError(err.message || "Failed to load skill graph");
    } finally {
      setLoading(false);
    }
  }, [navigate]);

  useEffect(() => { loadGraph(); }, [loadGraph]);

  const categories = useMemo(() => [...new Set(rawNodes.map((node) => node.categoryName).filter(Boolean))], [rawNodes]);
  const visibleNodes = useMemo(
    () => selectedCategory === "ALL" ? rawNodes : rawNodes.filter((node) => node.categoryName === selectedCategory),
    [rawNodes, selectedCategory]
  );
  const visibleEdges = useMemo(() => {
    if (selectedCategory === "ALL") return rawEdges;
    const visibleIds = new Set(visibleNodes.map((node) => node.id));
    return rawEdges.filter((edge) => visibleIds.has(edge.prerequisiteSkillId) && visibleIds.has(edge.dependentSkillId));
  }, [rawEdges, selectedCategory, visibleNodes]);
  const selectedNode = useMemo(
    () => visibleNodes.find((node) => node.id === selectedId) || null,
    [visibleNodes, selectedId]
  );
  const {
    skillId: questionSkillId,
    loading: questionsLoading,
    error: questionsError,
    fetchForSkill,
  } = useSkillQuestions();
  const questionStateMatchesSkill = questionSkillId === (selectedNode?.id || selectedNode?.slug);

  const selectNode = useCallback((id) => {
    const node = rawNodes.find((candidate) => candidate.id === id);
    if (!node) return;
    setSelectedId(node.id);
  }, [rawNodes]);

  const handleCategoryChange = useCallback((nextCategory) => {
    setSelectedCategory(nextCategory);
    setSelectedId((previous) => {
      if (!previous) return null;
      if (nextCategory === "ALL") return previous;
      const node = rawNodes.find((candidate) => candidate.id === previous);
      return node?.categoryName === nextCategory ? previous : null;
    });
  }, [rawNodes]);

  const takeQuickTest = useCallback(async (node) => {
    if (!node) return;
    if (onStartAssessment) {
      onStartAssessment(node);
      return;
    }
    const quickTestQuestions = await fetchForSkill(node);
    const identifier = node.id || node.slug;
    navigate(`/milestone-assessment/${encodeURIComponent(identifier)}`, {
      state: { quickTestQuestions, skillName: node.name },
    });
  }, [fetchForSkill, navigate, onStartAssessment]);

  const handleTakeQuickTest = useCallback(async () => {
    if (!selectedNode || !isLocked(selectedNode.status) || questionsLoading) return;
    try {
      await takeQuickTest(selectedNode);
    } catch {
      // useSkillQuestions exposes the error message for inline display.
    }
  }, [selectedNode, questionsLoading, takeQuickTest]);

  if (loading) {
    return <div className="flex min-h-[400px] flex-col items-center justify-center gap-3"><div className="h-9 w-9 animate-spin rounded-full border-3 border-violet-600 border-t-transparent" /><p className="text-sm font-medium text-slate-500">Loading your skill graph...</p></div>;
  }
  if (error) return <GraphError error={error} onRetry={loadGraph} />;
  if (!rawNodes.length) return <EmptyState onDashboard={() => navigate("/dashboard")} />;

  return (
    <div className="flex flex-col gap-6">
      <style>{`.skill-flow-wrapper .react-flow { background-color: #ffffff !important; color-scheme: light !important; --xy-background-color: #ffffff !important; --xy-background-color-default: #ffffff !important; --xy-edge-stroke-default: #cbd5e1 !important; }.skill-flow-wrapper .react-flow__background { background-color: #ffffff !important; }`}</style>
      <GraphHeader
        nodes={rawNodes}
        categories={categories}
        category={selectedCategory}
        onCategoryChange={handleCategoryChange}
        selectedNode={selectedNode}
        onTakeQuickTest={handleTakeQuickTest}
        quickTestLoading={questionStateMatchesSkill && questionsLoading}
        quickTestError={questionStateMatchesSkill ? questionsError : null}
      />
      <SkillCanvas nodes={visibleNodes} edges={visibleEdges} category={selectedCategory} selectedId={selectedNode?.id} onSelect={selectNode} />
    </div>
  );
}
