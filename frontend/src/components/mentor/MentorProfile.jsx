import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { API_BASE_URL } from "../../api/config";
import { apiFetch, getCurrentUser } from "../../api/auth";

export default function MentorProfile() {
  const user = getCurrentUser();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  const apiRoot = API_BASE_URL.replace(/\/+$/, "");

  useEffect(() => {
    let cancelled = false;

    async function loadMentorProfile() {
      setLoading(true);
      setError("");
      try {
        let res = await apiFetch(`${apiRoot}/mentor/profile`);
        if (res.status === 404) {
          res = await apiFetch(`${apiRoot}/mentor/profile`, { method: "POST" });
        }
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(data?.message || "Unable to load mentor profile.");
        }
        if (!cancelled) {
          setProfile(data);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err?.message || "Unable to load mentor profile.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadMentorProfile();
    return () => {
      cancelled = true;
    };
  }, [apiRoot]);

  function handleCopyKey() {
    if (!profile?.mentorKey) return;
    navigator.clipboard?.writeText(profile.mentorKey);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-6 py-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">Mentor Profile</h1>
          <p className="mt-1 text-sm text-slate-500">
            Your mentor account details and invite key.
          </p>
        </div>

        <Link
          to="/mentor/dashboard"
          className="inline-flex items-center justify-center rounded-full border border-slate-300 bg-white px-5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
        >
          Back to Mentor Dashboard
        </Link>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      <div className="grid gap-6 md:grid-cols-2">
        <div className="flex flex-col gap-3 rounded-2xl bg-white p-6 shadow">
          <h2 className="text-lg font-semibold text-slate-700">Account Information</h2>
          <div className="space-y-2 text-sm text-slate-600">
            <p>
              <span className="font-medium text-slate-800">Full Name:</span>{" "}
              {user?.fullName || "—"}
            </p>
            <p>
              <span className="font-medium text-slate-800">Email:</span>{" "}
              {user?.email || "—"}
            </p>
            <p>
              <span className="font-medium text-slate-800">Roles:</span>{" "}
              {user?.roles?.length ? user.roles.join(", ") : "MENTOR"}
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-3 rounded-2xl bg-white p-6 shadow">
          <h2 className="text-lg font-semibold text-slate-700">Mentor Details</h2>
          {loading ? (
            <p className="text-sm text-slate-500">Loading mentor profile...</p>
          ) : (
            <div className="space-y-3 text-sm text-slate-600">
              <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-4 py-3">
                <div>
                  <p className="text-xs font-medium text-slate-500">Unique Mentor Key</p>
                  <p className="text-base font-bold tracking-wide text-violet-600">
                    {profile?.mentorKey || "Unavailable"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCopyKey}
                  disabled={!profile?.mentorKey}
                  className="rounded-full bg-violet-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50 cursor-pointer"
                >
                  {copied ? "Copied" : "Copy Key"}
                </button>
              </div>
              <p>
                <span className="font-medium text-slate-800">Profile Status:</span>{" "}
                <span className="font-semibold text-violet-600">
                  {profile?.active ? "Active" : "Inactive"}
                </span>
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
