import octobyteLogo from "../../assets/octobyte-logo.jpeg";

const HIGHLIGHTS = [
  {
    title: "Adaptive Assessments",
    desc: "Pinpoint your exact skill gaps in minutes.",
  },
  {
    title: "AI-Guided Roadmaps",
    desc: "Follow a clear, step-by-step learning path.",
  },
  {
    title: "Mentor Guidance",
    desc: "Connect with mentors and track your growth.",
  },
];

export default function AuthLayout({ children }) {
  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-purple-950/60 to-slate-950 text-white grid md:grid-cols-3 items-center px-6 py-10 gap-8">
      {/* Left: OctoByte Logo */}
      <div className="hidden md:flex flex-col items-center justify-center text-center px-4">
        <img
          src={octobyteLogo}
          alt="OctoByte logo"
          className="w-24 h-24 rounded-2xl object-cover mb-5 shadow-lg shadow-purple-900/40"
        />
        <h2 className="text-3xl font-bold tracking-tight mb-2">OctoByte</h2>
        <p className="text-sm text-slate-300 max-w-xs leading-relaxed">
          Build real skills with clarity and confidence.
        </p>
      </div>

      {/* Center: Auth Form */}
      <div className="flex items-center justify-center w-full">
        {children}
      </div>

      {/* Right: Simple Highlights */}
      <div className="hidden md:flex flex-col justify-center gap-4 px-4 max-w-xs mx-auto">
        {HIGHLIGHTS.map((item) => (
          <div
            key={item.title}
            className="rounded-2xl bg-white/5 border border-white/10 p-4 backdrop-blur-sm"
          >
            <h3 className="text-sm font-semibold text-purple-300">
              {item.title}
            </h3>
            <p className="text-xs text-slate-300 mt-1">{item.desc}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
