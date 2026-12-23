import { useState } from "react";

// Reusable card matching the main Dashboard style
function Card({ title, children }) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-white p-6 shadow">
      <h3 className="text-lg font-semibold text-slate-700">{title}</h3>
      {children}
    </div>
  );
}

// Generates a one-time unique key per mentor and saves it in localStorage
function getOrCreateMentorKey() {
  const saved = localStorage.getItem("mentor_unique_key");
  if (saved) return saved;
  const randomPart = Math.random().toString(36).substring(2, 8).toUpperCase();
  const key = `MNT-${randomPart}`;
  localStorage.setItem("mentor_unique_key", key);
  return key;
}

const SAMPLE_STUDENTS = [
  {
    id: "stu-1",
    name: "Aarav Sharma",
    email: "aarav@example.com",
    lastScore: 78,
    completedSkills: 4,
    activeSkill: "JavaScript Async",
    status: "On Track",
  },
  {
    id: "stu-2",
    name: "Priya Nair",
    email: "priya@example.com",
    lastScore: 62,
    completedSkills: 2,
    activeSkill: "React Hooks",
    status: "Needs Review",
  },
  {
    id: "stu-3",
    name: "Rohan Verma",
    email: "rohan@example.com",
    lastScore: 91,
    completedSkills: 6,
    activeSkill: "System Design Basics",
    status: "Ahead",
  },
];

const INITIAL_SKILLS = [
  { id: "sk-1", name: "JavaScript Async", level: "Intermediate", source: "Platform" },
  { id: "sk-2", name: "React Hooks", level: "Intermediate", source: "Platform" },
];

export default function MentorDashboard() {
  const [mentorKey] = useState(getOrCreateMentorKey);
  const [copied, setCopied] = useState(false);

  // Active section: "reports" | "students" | "skills"
  const [activeTab, setActiveTab] = useState("reports");

  // My Students -> View Student Details
  const [selectedStudent, setSelectedStudent] = useState(null);

  // Skill Management -> Generate New Skill Request | Create New Skill | Add New Skill
  const [skillMode, setSkillMode] = useState("generate");
  const [skills, setSkills] = useState(INITIAL_SKILLS);
  const [skillInput, setSkillInput] = useState("");
  const [skillLevel, setSkillLevel] = useState("Beginner");
  const [skillMessage, setSkillMessage] = useState("");

  function handleCopyKey() {
    navigator.clipboard?.writeText(mentorKey);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function handleSkillSubmit(e) {
    e.preventDefault();
    const trimmed = skillInput.trim();
    if (!trimmed) return;

    if (skillMode === "generate") {
      setSkillMessage(`Skill request submitted for "${trimmed}".`);
    } else if (skillMode === "create") {
      setSkills((prev) => [
        ...prev,
        { id: `sk-${Date.now()}`, name: trimmed, level: skillLevel, source: "Created" },
      ]);
      setSkillMessage(`Created new skill "${trimmed}".`);
    } else {
      setSkills((prev) => [
        ...prev,
        { id: `sk-${Date.now()}`, name: trimmed, level: skillLevel, source: "Added" },
      ]);
      setSkillMessage(`Added "${trimmed}" to your skill list.`);
    }

    setSkillInput("");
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
            <p className="text-base font-bold tracking-wide text-violet-600">{mentorKey}</p>
          </div>
          <button
            type="button"
            onClick={handleCopyKey}
            className="rounded-full bg-violet-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-violet-700 cursor-pointer"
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

      {/* Section 1: Reports */}
      {activeTab === "reports" && (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          <Card title="Linked Students">
            <p className="text-5xl font-bold text-violet-600">{SAMPLE_STUDENTS.length}</p>
            <p className="text-sm text-slate-600">Students connected using your mentor key.</p>
          </Card>

          <Card title="Average Score">
            <p className="text-5xl font-bold text-violet-600">
              {Math.round(
                SAMPLE_STUDENTS.reduce((sum, s) => sum + s.lastScore, 0) /
                  SAMPLE_STUDENTS.length
              )}
              %
            </p>
            <p className="text-sm text-slate-600">Across recent IRT assessments.</p>
          </Card>

          <Card title="Active Skills">
            <p className="text-5xl font-bold text-violet-600">{skills.length}</p>
            <p className="text-sm text-slate-600">Skills currently managed in your track.</p>
          </Card>
        </div>
      )}

      {/* Section 2: My Students + View Student Details */}
      {activeTab === "students" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 flex flex-col gap-4">
            {SAMPLE_STUDENTS.map((student) => (
              <div
                key={student.id}
                className="flex flex-col justify-between gap-4 rounded-2xl bg-white p-6 shadow sm:flex-row sm:items-center"
              >
                <div>
                  <h3 className="text-lg font-semibold text-slate-800">{student.name}</h3>
                  <p className="text-sm text-slate-500">{student.email}</p>
                  <p className="mt-1 text-sm text-slate-600">
                    Active: <span className="font-medium">{student.activeSkill}</span> · Score:{" "}
                    <span className="font-semibold text-violet-600">{student.lastScore}%</span>
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedStudent(student)}
                  className="rounded-full bg-violet-600 px-5 py-2 text-sm font-semibold text-white hover:bg-violet-700 cursor-pointer"
                >
                  View Student Details
                </button>
              </div>
            ))}
          </div>

          <Card title="Student Details">
            {selectedStudent ? (
              <div className="flex flex-col gap-2 text-sm text-slate-600">
                <p className="text-base font-semibold text-slate-800">{selectedStudent.name}</p>
                <p>Email: {selectedStudent.email}</p>
                <p>Last Assessment Score: {selectedStudent.lastScore}%</p>
                <p>Completed Skills: {selectedStudent.completedSkills}</p>
                <p>Current Focus: {selectedStudent.activeSkill}</p>
                <p>
                  Status:{" "}
                  <span className="font-semibold text-violet-600">{selectedStudent.status}</span>
                </p>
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
        <div className="grid gap-6 lg:grid-cols-2">
          <Card title="Skill Management">
            <div className="flex flex-wrap gap-2">
              {[
                { id: "generate", label: "Generate New Skill Request" },
                { id: "create", label: "Create New Skill" },
                { id: "add", label: "Add New Skill" },
              ].map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => {
                    setSkillMode(mode.id);
                    setSkillMessage("");
                  }}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    skillMode === mode.id
                      ? "bg-violet-600 text-white"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>

            <form onSubmit={handleSkillSubmit} className="mt-2 flex flex-col gap-3">
              <input
                type="text"
                placeholder={
                  skillMode === "generate"
                    ? "Topic or skill to request (e.g. GraphQL)"
                    : "Skill name (e.g. Docker Basics)"
                }
                value={skillInput}
                onChange={(e) => setSkillInput(e.target.value)}
                className="w-full rounded-md border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-violet-500"
              />

              {skillMode !== "generate" && (
                <select
                  value={skillLevel}
                  onChange={(e) => setSkillLevel(e.target.value)}
                  className="w-full rounded-md border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-violet-500"
                >
                  <option value="Beginner">Beginner</option>
                  <option value="Intermediate">Intermediate</option>
                  <option value="Advanced">Advanced</option>
                </select>
              )}

              <button
                type="submit"
                className="rounded-full bg-violet-600 py-2.5 text-sm font-semibold text-white hover:bg-violet-700 cursor-pointer"
              >
                {skillMode === "generate"
                  ? "Submit Skill Request"
                  : skillMode === "create"
                  ? "Create Skill"
                  : "Add Skill"}
              </button>

              {skillMessage && (
                <p className="text-sm font-medium text-violet-600">{skillMessage}</p>
              )}
            </form>
          </Card>

          <Card title="Managed Skills">
            <div className="flex flex-col gap-3">
              {skills.map((skill) => (
                <div
                  key={skill.id}
                  className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-4 py-3"
                >
                  <div>
                    <p className="font-semibold text-slate-800">{skill.name}</p>
                    <p className="text-xs text-slate-500">{skill.level}</p>
                  </div>
                  <span className="rounded-full bg-violet-100 px-3 py-1 text-xs font-semibold text-violet-700">
                    {skill.source}
                  </span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
