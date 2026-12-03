import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, RotateCcw } from "lucide-react";
import { API_BASE_URL } from "../../api/config";
import { clearAuthSession, getAuthToken } from "../../api/auth";
import SkillCanvas from "./SkillCanvas";
import SkillQuestions from "./SkillQuestions";
import useSkillQuestions from "./useSkillQuestions";
import {
  CATEGORY_THEMES,
  DEFAULT_THEME,
  DEFAULT_TRACK_ID,
  getRelatedSkillNames,
  getStatusCounts,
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

function GraphHeader({ nodes, categories, category, onCategoryChange, onRefresh, onDashboard }) {
  const { mastered, unlocked } = getStatusCounts(nodes);
  return (
    <div className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-800">My Skill Graph</h2>
          <p className="mt-1 text-sm text-slate-500">
            Interactive prerequisite roadmap organized by learning category.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={onDashboard}
            className="rounded-full border border-violet-200 px-5 py-2 text-sm font-semibold text-violet-700 hover:bg-violet-50 cursor-pointer"
          >
            Dashboard
          </button>
          <button
            onClick={onRefresh}
            className="flex items-center gap-1.5 rounded-full bg-violet-600 px-5 py-2 text-sm font-semibold text-white hover:bg-violet-700 cursor-pointer shadow-sm shadow-purple-500/20"
          >
            <RotateCcw className="h-4 w-4" />
            Refresh Graph
          </button>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-3 gap-3">
        <div className="rounded-xl border border-slate-100 bg-slate-50 p-4">
          <p className="text-xs font-medium text-slate-500">Total Skills</p>
          <p className="mt-1 text-2xl font-bold text-slate-800">{nodes.length}</p>
        </div>
        <div className="rounded-xl border border-purple-100 bg-purple-50/70 p-4">
          <p className="text-xs font-medium text-purple-600">Unlocked</p>
          <p className="mt-1 text-2xl font-bold text-purple-700">{unlocked}</p>
        </div>
        <div className="rounded-xl border border-emerald-100 bg-emerald-50/70 p-4">
          <p className="text-xs font-medium text-emerald-600">Mastered</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700">{mastered}</p>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
        <span className="mr-1 text-xs font-semibold uppercase tracking-wider text-slate-400">
          Filter:
        </span>
        <button
          onClick={() => onCategoryChange("ALL")}
          className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
            category === "ALL"
              ? "bg-slate-900 text-white shadow-sm"
              : "bg-slate-100 text-slate-600 hover:bg-slate-200"
          }`}
        >
          All Categories ({nodes.length})
        </button>
        {categories.map((name) => {
          const theme = CATEGORY_THEMES[name] || DEFAULT_THEME;
          const count = nodes.filter(
            (node) => node.categoryName === name
          ).length;
          const active = category === name;
          return (
            <button
              key={name}
              onClick={() => onCategoryChange(name)}
              className={`flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                active
                  ? "border-transparent bg-violet-600 text-white shadow-sm"
                  : `${theme.badge} hover:brightness-95`
              }`}
            >
              <span>{name}</span>
              <span
                className={`rounded-full px-1.5 py-0.2 text-[10px] ${
                  active ? "bg-white/20 text-white" : "bg-white text-slate-600"
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function SkillDetails({ skill, nodes, edges, onStartAssessment }) {
  const navigate = useNavigate();
  const prerequisites = getRelatedSkillNames(skill, nodes, edges, "prerequisites");
  const unlocks = getRelatedSkillNames(skill, nodes, edges, "unlocks");

  function startAssessment() {
    if (onStartAssessment) onStartAssessment();
    else navigate("/assessment");
  }

  return (
    <div className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-[#7056ED]">
            Selected Skill Details
          </span>
          <h3 className="mt-1 text-2xl font-bold text-slate-800">{skill.name}</h3>
        </div>
        <button
          onClick={startAssessment}
          className="flex items-center gap-1.5 self-start rounded-full bg-[#7056ED] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#5f44e2] cursor-pointer shadow-md shadow-purple-500/20"
        >
          <span>Take Assessment</span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-100 bg-slate-50 p-4">
          <span className="text-xs text-slate-500">Category</span>
          <p className="mt-1 font-semibold text-slate-700">{skill.categoryName || "General"}</p>
        </div>
        <div className="rounded-xl border border-slate-100 bg-slate-50 p-4">
          <span className="text-xs text-slate-500">Status</span>
          <p className="mt-1 font-semibold text-slate-700">{skill.status || "LOCKED"}</p>
        </div>
        <div className="rounded-xl border border-slate-100 bg-slate-50 p-4">
          <span className="text-xs text-slate-500">Mastery Score</span>
          <p className="mt-1 font-semibold text-slate-700">
            {Math.round(Number(skill.masteryScore ?? 0) * 100)}%
          </p>
        </div>
        <div className="rounded-xl border border-slate-100 bg-slate-50 p-4">
          <span className="text-xs text-slate-500">Difficulty</span>
          <p className="mt-1 font-semibold text-slate-700">
            {skill.difficultyLevel || "Unspecified"}
          </p>
        </div>
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-100 bg-slate-50 p-4">
          <span className="text-xs text-slate-500">Prerequisites</span>
          <p className="mt-1 text-sm text-slate-700">
            {prerequisites.length ? prerequisites.join(", ") : "None (Root Skill)"}
          </p>
        </div>
        <div className="rounded-xl border border-slate-100 bg-slate-50 p-4">
          <span className="text-xs text-slate-500">Directly Unlocks</span>
          <p className="mt-1 text-sm text-slate-700">
            {unlocks.length ? unlocks.join(", ") : "None (Terminal Skill)"}
          </p>
        </div>
      </div>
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
  const [isQuestionModalOpen, setIsQuestionModalOpen] = useState(false);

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
      setSelectedId((previous) => nodes.some((node) => node.id === previous) ? previous : nodes[0]?.id || null);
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
    () => visibleNodes.find((node) => node.id === selectedId) || rawNodes.find((node) => node.id === selectedId) || visibleNodes[0] || null,
    [visibleNodes, rawNodes, selectedId]
  );
  const { questions, loading: questionsLoading, error: questionsError, retry } = useSkillQuestions(selectedNode);

  const selectNode = useCallback((id) => {
    setSelectedId(id);
    setIsQuestionModalOpen(true);
  }, []);

  const takeQuickTest = useCallback((node) => {
    if (!node) return;
    if (onStartAssessment) {
      onStartAssessment(node);
      return;
    }
    if (questions.length !== 5) return;
    const identifier = node.id || node.slug;
    navigate(`/milestone-assessment/${encodeURIComponent(identifier)}`, {
      state: { quickTestQuestionIds: questions.map((question) => question.id) },
    });
  }, [navigate, onStartAssessment, questions]);

  if (loading) {
    return <div className="flex min-h-[400px] flex-col items-center justify-center gap-3"><div className="h-9 w-9 animate-spin rounded-full border-3 border-violet-600 border-t-transparent" /><p className="text-sm font-medium text-slate-500">Loading your skill graph...</p></div>;
  }
  if (error) return <GraphError error={error} onRetry={loadGraph} />;
  if (!rawNodes.length) return <EmptyState onDashboard={() => navigate("/dashboard")} />;

  return (
    <div className="flex flex-col gap-6">
      <style>{`.skill-flow-wrapper .react-flow { background-color: #ffffff !important; color-scheme: light !important; --xy-background-color: #ffffff !important; --xy-background-color-default: #ffffff !important; --xy-edge-stroke-default: #94a3b8 !important; }.skill-flow-wrapper .react-flow__background { background-color: #ffffff !important; }`}</style>
      <GraphHeader nodes={rawNodes} categories={categories} category={selectedCategory} onCategoryChange={setSelectedCategory} onRefresh={loadGraph} onDashboard={() => navigate("/dashboard")} />
      <SkillCanvas nodes={visibleNodes} edges={visibleEdges} category={selectedCategory} selectedId={selectedNode?.id} onSelect={selectNode} />
      <SkillQuestions skill={selectedNode} questions={questions} loading={questionsLoading} error={questionsError} retry={retry} onStart={takeQuickTest} modalOpen={isQuestionModalOpen} onClose={() => setIsQuestionModalOpen(false)} />
      {selectedNode && <SkillDetails skill={selectedNode} nodes={rawNodes} edges={rawEdges} onStartAssessment={onStartAssessment} />}
    </div>
  );
}
