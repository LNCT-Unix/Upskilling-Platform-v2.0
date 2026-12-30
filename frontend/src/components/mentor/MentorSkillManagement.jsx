import { useEffect, useState } from "react";
import { API_BASE_URL } from "../../api/config";
import { apiFetch } from "../../api/auth";

const INPUT_CLASS =
  "w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-violet-500";

function toSlug(value) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export default function MentorSkillManagement() {
  const apiRoot = API_BASE_URL.replace(/\/+$/, "");

  const [tracks, setTracks] = useState([]);
  const [categories, setCategories] = useState([]);
  const [selectedTrack, setSelectedTrack] = useState(null);
  const [skills, setSkills] = useState([]);
  const [loading, setLoading] = useState(true);
  const [skillsLoading, setSkillsLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const [trackForm, setTrackForm] = useState({ name: "", slug: "", description: "" });
  const [skillForm, setSkillForm] = useState({
    name: "",
    slug: "",
    categoryId: "",
    difficultyLevel: "BEGINNER",
    description: "",
  });

  useEffect(() => {
    let cancelled = false;

    async function loadInitial() {
      setLoading(true);
      setError("");
      try {
        const [tracksRes, catsRes] = await Promise.all([
          apiFetch(`${apiRoot}/mentor/tracks`),
          apiFetch(`${apiRoot}/mentor/categories`),
        ]);
        if (!tracksRes.ok || !catsRes.ok) {
          throw new Error("Unable to load tracks or skill categories.");
        }
        const [tracksData, catsData] = await Promise.all([tracksRes.json(), catsRes.json()]);
        if (!cancelled) {
          const catList = Array.isArray(catsData) ? catsData : [];
          setTracks(Array.isArray(tracksData) ? tracksData : []);
          setCategories(catList);
          if (catList.length > 0) {
            setSkillForm((prev) => ({ ...prev, categoryId: prev.categoryId || catList[0].id }));
          }
        }
      } catch (err) {
        if (!cancelled) setError(err?.message || "Unable to load tracks.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadInitial();
    return () => {
      cancelled = true;
    };
  }, [apiRoot]);

  async function loadSkills(trackId) {
    setSkillsLoading(true);
    try {
      const res = await apiFetch(`${apiRoot}/mentor/tracks/${encodeURIComponent(trackId)}/skills`);
      if (!res.ok) throw new Error("Unable to load skills for this track.");
      const data = await res.json();
      setSkills(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err?.message || "Unable to load skills.");
    } finally {
      setSkillsLoading(false);
    }
  }

  async function handleSelectTrack(track) {
    setError("");
    setMessage("");
    setSelectedTrack(track);
    setSkills([]);
    await loadSkills(track.id);
  }

  async function handleCreateTrack(e) {
    e.preventDefault();
    if (busy) return;
    setError("");
    setMessage("");
    const name = trackForm.name.trim();
    const slug = toSlug(trackForm.slug || name);
    if (!name || !slug) {
      setError("Track name and slug are required.");
      return;
    }

    setBusy(true);
    try {
      const res = await apiFetch(`${apiRoot}/mentor/tracks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          slug,
          description: trackForm.description.trim() || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message || "Unable to create track.");

      setTracks((prev) => [...prev, data]);
      setTrackForm({ name: "", slug: "", description: "" });
      setMessage(`Track "${data.name}" created as draft.`);
      await handleSelectTrack(data);
    } catch (err) {
      setError(err?.message || "Unable to create track.");
    } finally {
      setBusy(false);
    }
  }

  async function handlePublishTrack(track) {
    if (busy) return;
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const res = await apiFetch(
        `${apiRoot}/mentor/tracks/${encodeURIComponent(track.id)}/publish`,
        { method: "POST" }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message || "Unable to publish track.");

      setTracks((prev) =>
        prev.map((t) =>
          t.id === track.id
            ? { ...t, status: data.status, active: data.active, validated: true }
            : t
        )
      );
      if (selectedTrack?.id === track.id) {
        setSelectedTrack((prev) =>
          prev ? { ...prev, status: data.status, active: data.active, validated: true } : prev
        );
      }
      setMessage(`Track "${track.name}" published.`);
    } catch (err) {
      setError(err?.message || "Unable to publish track.");
    } finally {
      setBusy(false);
    }
  }

  async function handleAddSkill(e) {
    e.preventDefault();
    if (!selectedTrack || busy) return;
    setError("");
    setMessage("");
    const name = skillForm.name.trim();
    const slug = toSlug(skillForm.slug || name);
    if (!name || !slug || !skillForm.categoryId) {
      setError("Skill name, slug, and category are required.");
      return;
    }

    setBusy(true);
    try {
      const res = await apiFetch(
        `${apiRoot}/mentor/tracks/${encodeURIComponent(selectedTrack.id)}/skills`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name,
            slug,
            categoryId: skillForm.categoryId,
            difficultyLevel: skillForm.difficultyLevel,
            description: skillForm.description.trim() || null,
            sortOrder: skills.length + 1,
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message || "Unable to add skill.");

      setSkills((prev) => [...prev, data]);
      setSkillForm((prev) => ({ ...prev, name: "", slug: "", description: "" }));
      setMessage(`Skill "${data.name}" added.`);
    } catch (err) {
      setError(err?.message || "Unable to add skill.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveSkill(skill) {
    if (!selectedTrack || busy) return;
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const res = await apiFetch(
        `${apiRoot}/mentor/tracks/${encodeURIComponent(selectedTrack.id)}/skills/${encodeURIComponent(skill.id)}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.message || "Unable to remove skill.");
      }
      setSkills((prev) => prev.filter((s) => s.id !== skill.id));
      setMessage(`Skill "${skill.name}" removed.`);
    } catch (err) {
      setError(err?.message || "Unable to remove skill.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </div>
      )}
      {message && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700"
        >
          {message}
        </div>
      )}

      {/* Create Track */}
      <form onSubmit={handleCreateTrack} className="rounded-2xl bg-white p-6 shadow">
        <h3 className="mb-4 text-lg font-semibold text-slate-700">Create New Track</h3>
        <div className="grid gap-3 sm:grid-cols-3">
          <input
            type="text"
            placeholder="Track name"
            value={trackForm.name}
            onChange={(e) => setTrackForm((prev) => ({ ...prev, name: e.target.value }))}
            required
            className={INPUT_CLASS}
          />
          <input
            type="text"
            placeholder="Slug (auto from name)"
            value={trackForm.slug}
            onChange={(e) => setTrackForm((prev) => ({ ...prev, slug: e.target.value }))}
            className={INPUT_CLASS}
          />
          <input
            type="text"
            placeholder="Short description (optional)"
            value={trackForm.description}
            onChange={(e) => setTrackForm((prev) => ({ ...prev, description: e.target.value }))}
            className={INPUT_CLASS}
          />
        </div>
        <button
          type="submit"
          disabled={busy}
          className="mt-4 rounded-full bg-violet-600 px-5 py-2 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-50 cursor-pointer"
        >
          Create Track
        </button>
      </form>

      {/* Track List + Selected Track Skills */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-3">
          <h3 className="text-lg font-semibold text-slate-700">My Tracks</h3>
          {loading ? (
            <div className="rounded-2xl bg-white p-6 text-sm text-slate-500 shadow">
              Loading tracks...
            </div>
          ) : tracks.length === 0 ? (
            <div className="rounded-2xl bg-white p-6 text-sm text-slate-500 shadow">
              No tracks created yet.
            </div>
          ) : (
            tracks.map((track) => (
              <div
                key={track.id}
                className={`flex flex-col gap-3 rounded-2xl bg-white p-5 shadow ${
                  selectedTrack?.id === track.id ? "ring-2 ring-violet-500" : ""
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-slate-800">{track.name}</p>
                    <p className="text-xs text-slate-500">{track.slug}</p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      track.status === "PUBLISHED"
                        ? "bg-emerald-100 text-emerald-700"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {track.status}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleSelectTrack(track)}
                    className="rounded-full border border-slate-200 px-4 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Manage Skills
                  </button>
                  {track.status !== "PUBLISHED" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handlePublishTrack(track)}
                      className="rounded-full bg-violet-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50 cursor-pointer"
                    >
                      Publish
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="rounded-2xl bg-white p-6 shadow lg:col-span-2">
          <h3 className="mb-4 text-lg font-semibold text-slate-700">
            {selectedTrack ? `Skills: ${selectedTrack.name}` : "Track Skills"}
          </h3>

          {!selectedTrack ? (
            <p className="text-sm text-slate-500">
              Select a track and click &ldquo;Manage Skills&rdquo; to view, add, or remove skills.
            </p>
          ) : (
            <div className="flex flex-col gap-5">
              <form onSubmit={handleAddSkill} className="grid gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-2">
                <input
                  type="text"
                  placeholder="Skill name"
                  value={skillForm.name}
                  onChange={(e) => setSkillForm((prev) => ({ ...prev, name: e.target.value }))}
                  required
                  className={INPUT_CLASS}
                />
                <input
                  type="text"
                  placeholder="Skill slug (auto from name)"
                  value={skillForm.slug}
                  onChange={(e) => setSkillForm((prev) => ({ ...prev, slug: e.target.value }))}
                  className={INPUT_CLASS}
                />
                <select
                  value={skillForm.categoryId}
                  onChange={(e) => setSkillForm((prev) => ({ ...prev, categoryId: e.target.value }))}
                  required
                  className={INPUT_CLASS}
                >
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
                <select
                  value={skillForm.difficultyLevel}
                  onChange={(e) =>
                    setSkillForm((prev) => ({ ...prev, difficultyLevel: e.target.value }))
                  }
                  className={INPUT_CLASS}
                >
                  <option value="BEGINNER">BEGINNER</option>
                  <option value="INTERMEDIATE">INTERMEDIATE</option>
                  <option value="ADVANCED">ADVANCED</option>
                </select>
                <input
                  type="text"
                  placeholder="Description (optional)"
                  value={skillForm.description}
                  onChange={(e) =>
                    setSkillForm((prev) => ({ ...prev, description: e.target.value }))
                  }
                  className={`${INPUT_CLASS} sm:col-span-2`}
                />
                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    disabled={busy || categories.length === 0}
                    className="rounded-full bg-violet-600 px-5 py-2 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50 cursor-pointer"
                  >
                    Add Skill
                  </button>
                </div>
              </form>

              {skillsLoading ? (
                <p className="text-sm text-slate-500">Loading skills...</p>
              ) : skills.length === 0 ? (
                <p className="text-sm text-slate-500">No skills added to this track yet.</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {skills.map((skill) => (
                    <li key={skill.id} className="flex items-center justify-between gap-3 py-3">
                      <div>
                        <p className="text-sm font-semibold text-slate-800">{skill.name}</p>
                        <p className="text-xs text-slate-500">
                          {skill.categoryName} · {skill.difficultyLevel} · {skill.slug}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleRemoveSkill(skill)}
                        className="rounded-full border border-red-200 px-3 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50 cursor-pointer"
                      >
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
