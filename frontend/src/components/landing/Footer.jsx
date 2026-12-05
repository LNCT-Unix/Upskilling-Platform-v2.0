import { useNavigate } from "react-router-dom";
import OctoByteLogo from "./OctoByteLogo";

const footerNavigation = [
  { label: "Home", href: "#home", section: "home" },
  {
    label: "How it works",
    href: "#how-it-works",
    section: "how-it-works",
  },
  { label: "Features", href: "#features", section: "features" },
];

const platformCapabilities = [
  "Adaptive IRT Diagnostic Engine",
  "Topological DAG Roadmaps",
  "Automated Code Auditing",
  "Verified Job Match Score",
];

export default function Footer({ setActiveSection }) {
  const navigate = useNavigate();

  return (
    <footer className="bg-white border-t border-slate-200/80 pt-14 pb-8 mt-12">
      <div className="max-w-7xl mx-auto px-6 sm:px-10">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10 pb-12 border-b border-slate-100">
          <div className="md:col-span-5 space-y-4">
            <OctoByteLogo />
            <p className="text-xs text-slate-500 max-w-sm leading-relaxed">
              Diagnose your skill gaps, follow AI-driven topological roadmaps,
              and verify project code for real job readiness.
            </p>
          </div>

          <div className="md:col-span-3 space-y-3">
            <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
              Navigation
            </h4>
            <ul className="space-y-2 text-xs text-slate-600 font-medium">
              {footerNavigation.map((item) => (
                <li key={item.section}>
                  <a
                    href={item.href}
                    onClick={() => setActiveSection(item.section)}
                    className="hover:text-[#7056ED] transition-colors"
                  >
                    {item.label}
                  </a>
                </li>
              ))}
              <li>
                <button
                  onClick={() => navigate("/login")}
                  className="hover:text-[#7056ED] transition-colors text-left"
                >
                  Sign In
                </button>
              </li>
            </ul>
          </div>

          <div className="md:col-span-4 space-y-3">
            <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
              Platform Capabilities
            </h4>
            <ul className="space-y-2 text-xs text-slate-600 font-medium">
              {platformCapabilities.map((capability) => (
                <li key={capability}>{capability}</li>
              ))}
            </ul>
          </div>
        </div>

        <div className="pt-8 flex flex-col sm:flex-row items-center justify-between text-xs text-slate-400 gap-4">
          <p>© {new Date().getFullYear()} octoByte. All rights reserved.</p>
          <div className="flex items-center gap-6">
            <a href="/privacy-policy" className="hover:text-slate-600 transition-colors">
              Privacy Policy
            </a>
            <a href="/terms-of-service" className="hover:text-slate-600 transition-colors">
              Terms of Service
            </a>
            <a href="/cookie-policy" className="hover:text-slate-600 transition-colors">
              Cookie Settings
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
