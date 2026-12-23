import { useNavigate } from "react-router-dom";
import OctoByteLogo from "./OctoByteLogo";

const navigationLinks = [
  { id: "home", label: "Home" },
  { id: "how-it-works", label: "How it works" },
  { id: "features", label: "Features" },
];

const CTA_BUTTON_CLASS =
  "bg-[#7056ED] hover:bg-[#5f44e2] text-white font-semibold text-sm px-6 py-2.5 rounded-full shadow-md shadow-purple-500/20 hover:shadow-lg transition-all flex items-center gap-1.5 cursor-pointer";

export default function Navbar({ activeSection, setActiveSection }) {
  const navigate = useNavigate();

  const getNavLinkClass = (sectionId) => {
    const baseClass = "relative py-1 transition-colors";

    return activeSection === sectionId
      ? `${baseClass} text-[#7056ED] after:absolute after:bottom-0 after:left-0 after:w-full after:h-[2.5px] after:bg-[#7056ED] after:rounded-full`
      : `${baseClass} text-slate-600 hover:text-[#7056ED]`;
  };

  return (
    <header className="bg-[#F7F8FC] border-b border-slate-200/60 sticky top-0 z-50 backdrop-blur-md bg-white/70">
      <div className="max-w-7xl mx-auto px-6 sm:px-10 h-20 flex items-center justify-between">
        <a href="#home" onClick={() => setActiveSection("home")}>
          <OctoByteLogo />
        </a>

        <nav className="hidden md:flex items-center gap-10 font-semibold text-sm">
          {navigationLinks.map((link) => (
            <a
              key={link.id}
              href={`#${link.id}`}
              onClick={() => setActiveSection(link.id)}
              className={getNavLinkClass(link.id)}
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-4 sm:gap-6">
          <button
            onClick={() => navigate("/mentor/signup")}
            className={CTA_BUTTON_CLASS}
          >
            <span>Mentor Sign Up</span>
          </button>

          <button
            onClick={() => navigate("/signup")}
            className={CTA_BUTTON_CLASS}
          >
            <span>Get started / Sign Up</span>
          </button>
        </div>
      </div>
    </header>
  );
}
