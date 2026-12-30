import { useEffect, useState } from "react";
import { API_BASE_URL } from "../../api/config";
import { apiFetch } from "../../api/auth";

function Card({ title, children }) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-white p-6 shadow">
      <h3 className="text-lg font-semibold text-slate-700">{title}</h3>
      {children}
    </div>
  );
}

export default function MentorDashboard() {
  const [mentorKey, setMentorKey] = useState("");
  const [copied, setCopied] = useState(false);
  const [dashboard, setDashboard] = useState(null);
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [activeTab, setActiveTab] = useState("reports");
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [studentProgress, setStudentProgress] = useState(null);
  const [loadingProgress, setLoadingProgress] = useState(false);

  const apiRoot = API_BASE_URL.replace(/\/+$/, "");

  useEffect(() => {
    let cancelled = false;

    async function loadDashboard() {
      setLoading(true);
      setError("");

      try {
        let profileRes = await apiFetch(`${apiRoot}/mentor/profile`);
        if (profileRes.status === 404) {
          profileRes = await apiFetch(`${apiRoot}/mentor/profile`, { method: "POST" });
        }

        const [dashboardRes, studentsRes] = await Promise.all([
          apiFetch(`${apiRoot}/mentor/dashboard`),
          apiFetch(`${apiRoot}/mentor/students`),
        ]);

        if (!profileRes.ok || !dashboardRes.ok || !studentsRes.ok) {
          throw new Error("Unable to load mentor dashboard data.");
        }

        const [profileData, dashboardData, studentsData] = await Promise.all([
          profileRes.json(),
          dashboardRes.json(),
          studentsRes.json(),
        ]);

        if (!cancelled) {
          setMentorKey(profileData?.mentorKey || "");
          setDashboard(dashboardData || null);
          setStudents(Array.isArray(studentsData) ? studentsData : []);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err?.message || "Unable to load mentor dashboard data.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadDashboard();
    return () => {
      cancelled = true;
    };
  }, [apiRoot]);

  function handleCopyKey() {
    if (!mentorKey) return;
    navigator.clipboard?.writeText(mentorKey);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function handleSelectStudent(student) {
    setSelectedStudent(student);
    setStudentProgress(null);
    setLoadingProgress(true);
    try {
      const res = await apiFetch(
        `${apiRoot}/mentor/students/${encodeURIComponent(student.studentId)}/progress`
      );
      if (res.ok) {
        const data = await res.json();
        setStudentProgress(data);
      }
    } catch {
      // Keep summary view if detailed progress fails
    } finally {
      setLoadingProgress(false);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-6 py-8">
      {/* Header + Unique Mentor Key */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-3xl font-bold text-slate-900">Mentor Dashboard</h2>
          <p className="mt-1 text-sm text-slate-500">
            Track your students, review reports, and manage skills.
          </p>
        </div>

        <div className="flex items-center gap-3 rounded-2xl bg-white px-4 py-3 shadow">
          <div>
            <p className="text-xs font-medium text-slate-500">Unique Mentor Key</p>
            <p className="text-base font-bold tracking-wide text-violet-600">
              {loading ? "Loading..." : mentorKey || "Unavailable"}
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopyKey}
            disabled={!mentorKey}
            className="rounded-full bg-violet-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50 cursor-pointer"
          >
            {copied ? "Copied" : "Copy Key"}
          </button>
        </div>
      </div>

      {/* Main 3-section navigation */}
      <div className="flex flex-wrap gap-3">
        {[
          { id: "reports", label: "Reports" },
          { id: "students", label: "My Students" },
          { id: "skills", label: "Skill Management" },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setActiveTab(tab.id);
              setSelectedStudent(null);
              setStudentProgress(null);
            }}
            className={`rounded-full px-5 py-2 text-sm font-semibold transition-colors cursor-pointer ${
              activeTab === tab.id
                ? "bg-violet-600 text-white"
                : "bg-white text-slate-700 shadow hover:bg-slate-50"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl bg-white p-8 text-center text-sm text-slate-500 shadow">
          Loading mentor dashboard...
        </div>
      ) : (
        <>
          {/* Section 1: Reports */}
          {activeTab === "reports" && (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              <Card title="Linked Students">
                <p className="text-5xl font-bold text-violet-600">
                  {dashboard?.totalStudents ?? 0}
                </p>
                <p className="text-sm text-slate-600">
                  {dashboard?.activeStudents ?? 0} active students connected using your mentor key.
                </p>
              </Card>

              <Card title="Average Score">
                <p className="text-5xl font-bold text-violet-600">
                  {dashboard?.averageIrtScore != null
                    ? `${Math.round(dashboard.averageIrtScore)}%`
                    : "—"}
                </p>
                <p className="text-sm text-slate-600">Across recent IRT assessments.</p>
              </Card>

              <Card title="Completed IRT">
                <p className="text-5xl font-bold text-violet-600">
                  {dashboard?.studentsCompletedIrt ?? 0}
                </p>
                <p className="text-sm text-slate-600">
                  Students who have completed at least one assessment.
                </p>
              </Card>
            </div>
          )}

          {/* Section 2: My Students + View Student Details */}
          {activeTab === "students" && (
            <div className="grid gap-6 lg:grid-cols-3">
              <div className="lg:col-span-2 flex flex-col gap-4">
                {students.length === 0 ? (
                  <Card title="No Students Connected">
                    <p className="text-sm text-slate-500">
                      Share your mentor key ({mentorKey || "—"}) with students so they can link
                      their accounts.
                    </p>
                  </Card>
                ) : (
                  students.map((student) => (
                    <div
                      key={student.studentId}
                      className="flex flex-col justify-between gap-4 rounded-2xl bg-white p-6 shadow sm:flex-row sm:items-center"
                    >
                      <div>
                        <h3 className="text-lg font-semibold text-slate-800">
                          {student.fullName}
                        </h3>
                        <p className="text-sm text-slate-500">{student.email}</p>
                        <p className="mt-1 text-sm text-slate-600">
                          Completed Assessments:{" "}
                          <span className="font-medium">{student.completedAssessments}</span> ·
                          Score:{" "}
                          <span className="font-semibold text-violet-600">
                            {student.latestIrtScore != null
                              ? `${Math.round(student.latestIrtScore)}%`
                              : "—"}
                          </span>
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleSelectStudent(student)}
                        className="rounded-full bg-violet-600 px-5 py-2 text-sm font-semibold text-white hover:bg-violet-700 cursor-pointer"
                      >
                        View Student Details
                      </button>
                    </div>
                  ))
                )}
              </div>

              <Card title="Student Details">
                {selectedStudent ? (
                  <div className="flex flex-col gap-2 text-sm text-slate-600">
                    <p className="text-base font-semibold text-slate-800">
                      {selectedStudent.fullName}
                    </p>
                    <p>Email: {selectedStudent.email}</p>
                    <p>
                      Last Assessment Score:{" "}
                      {selectedStudent.latestIrtScore != null
                        ? `${Math.round(selectedStudent.latestIrtScore)}%`
                        : "—"}
                    </p>
                    <p>Completed Assessments: {selectedStudent.completedAssessments}</p>
                    <p>
                      Link Status:{" "}
                      <span className="font-semibold text-violet-600">
                        {selectedStudent.status}
                      </span>
                    </p>
                    {loadingProgress && (
                      <p className="text-xs text-slate-400">Loading detailed progress...</p>
                    )}
                    {studentProgress && (
                      <p className="text-xs text-slate-500">
                        Mastered Skills: {studentProgress.masteredSkillsCount ?? 0} /{" "}
                        {studentProgress.totalSkillsCount ?? 0}
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="text-sm text-slate-500">
                    Select a student and click &ldquo;View Student Details&rdquo; to inspect their
                    progress.
                  </p>
                )}
              </Card>
            </div>
          )}

          {/* Section 3: Skill Management */}
          {activeTab === "skills" && (
            <Card title="Skill Management">
              <p className="text-sm text-slate-500">
                Track-scoped skill management is available through the Mentor Track APIs. A
                mentor track listing endpoint is not yet exposed for this view.
              </p>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
