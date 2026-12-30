import { useEffect, useState } from "react";
import { API_BASE_URL } from "../../api/config";
import { apiFetch } from "../../api/auth";

export default function StudentMentorSection() {
  const apiRoot = API_BASE_URL.replace(/\/+$/, "");

  const [mentorKey, setMentorKey] = useState("");
  const [tracks, setTracks] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function loadTracks() {
    try {
      const res = await apiFetch(`${apiRoot}/student/tracks`);
      if (!res.ok) return;
      const data = await res.json();
      setTracks(Array.isArray(data) ? data : []);
    } catch {
      // Keep dashboard usable if mentor tracks fail to load
    }
  }

  useEffect(() => {
    loadTracks();
  }, [apiRoot]);

  async function handleJoinMentor(e) {
    e.preventDefault();
    if (busy) return;
    setError("");
    setMessage("");
    const trimmed = mentorKey.trim();
    if (!trimmed) {
      setError("Please enter a mentor key.");
      return;
    }

    setBusy(true);
    try {
      const res = await apiFetch(`${apiRoot}/mentor/join`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mentorKey: trimmed }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message || "Unable to connect with this mentor key.");

      setMentorKey("");
      setMessage(`Connected to mentor ${data.mentorName || ""}.`.trim());
      await loadTracks();
    } catch (err) {
      setError(err?.message || "Unable to connect with this mentor key.");
    } finally {
      setBusy(false);
    }
  }

  async function handleEnroll(track) {
    if (busy) return;
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const res = await apiFetch(`${apiRoot}/tracks/${encodeURIComponent(track.trackId)}/enroll`, {
        method: "POST",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message || "Unable to enroll in this track.");

      setTracks((prev) =>
        prev.map((t) =>
          t.trackId === track.trackId ? { ...t, enrollmentStatus: "ENROLLED" } : t
        )
      );
      setMessage(`Enrolled in "${track.trackName}".`);
    } catch (err) {
      setError(err?.message || "Unable to enroll in this track.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-8 flex flex-col gap-4 rounded-2xl bg-white p-6 shadow">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h3 className="text-lg font-semibold text-slate-700">Mentor Connection</h3>
          <p className="text-sm text-slate-500">
            Enter your mentor&apos;s key to view and enroll in their published tracks.
          </p>
        </div>

        <form onSubmit={handleJoinMentor} className="flex gap-2">
          <input
            type="text"
            placeholder="MNT-XXXXXXXX"
            value={mentorKey}
            disabled={busy}
            onChange={(e) => {
              setMentorKey(e.target.value);
              if (error) setError("");
            }}
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-violet-500"
          />
          <button
            type="submit"
            disabled={busy}
            className="rounded-full bg-violet-600 px-5 py-2 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-50 cursor-pointer"
          >
            Connect
          </button>
        </form>
      </div>

      {error && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
          {message}
        </p>
      )}

      {tracks.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {tracks.map((track) => (
            <div
              key={track.trackId}
              className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 p-4"
            >
              <div>
                <p className="font-semibold text-slate-800">{track.trackName}</p>
                <p className="text-xs text-slate-500">Mentor: {track.mentorName}</p>
                {track.description && (
                  <p className="mt-1 text-sm text-slate-600">{track.description}</p>
                )}
              </div>
              {track.enrollmentStatus === "ENROLLED" ? (
                <span className="self-start rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-700">
                  Enrolled
                </span>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleEnroll(track)}
                  className="self-start rounded-full bg-violet-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50 cursor-pointer"
                >
                  Enroll
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
