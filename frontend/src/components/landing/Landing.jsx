import { useNavigate } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import Navbar from "./Navbar";
import HowItWorksSection from "./HowItWorksSection";
import FeaturesSection from "./FeaturesSection";
import Footer from "./Footer";
import useActiveSection from "../Hooks/useActiveSection";
import heroFemale from "../../assets/hero-female.jpeg";
import heroMale from "../../assets/hero-male.jpeg";

export default function Landing() {
  const navigate = useNavigate();
  const { activeSection, setActiveSection } = useActiveSection([
    "home",
    "how-it-works",
    "features",
  ]);

  return (
    <div className="min-h-screen bg-[#F7F8FC] text-slate-800 font-sans antialiased flex flex-col justify-between scroll-smooth">
      <div>
        <Navbar
          activeSection={activeSection}
          setActiveSection={setActiveSection}
        />
        <section
          id="home"
          className="pt-12 pb-16 md:pt-16 md:pb-24 overflow-hidden scroll-mt-20"
        >
          <div className="max-w-7xl mx-auto px-6 sm:px-10">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
              <div className="lg:col-span-7 space-y-6 text-left">
                <h1 className="text-4xl sm:text-5xl lg:text-[56px] font-extrabold text-slate-900 tracking-tight leading-[1.15]">
                  Diagnose your gaps, <br />
                  build real skills with{" "}
                  <span className="text-[#7056ED]">octoByte</span>
                </h1>

                <p className="text-base sm:text-lg text-slate-600 max-w-xl font-normal leading-relaxed">
                  Stop guessing what to learn. Learn in a structured &amp; organised way.
                </p>

                <div className="pt-2">
                  <button
                    onClick={() => navigate("/signup")}
                    className="bg-[#7056ED] hover:bg-[#5f44e2] text-white font-semibold text-base px-7 py-3.5 rounded-full shadow-lg shadow-purple-500/25 hover:shadow-xl hover:-translate-y-0.5 transition-all flex items-center gap-2"
                  >
                    <span>Start for free</span>
                    <ArrowRight className="w-4 h-4 stroke-[2.5]" />
                  </button>
                </div>

                <p className="text-xs sm:text-sm text-slate-500 font-medium pt-1">
                  Free for learners
                </p>
              </div>

              <div className="lg:col-span-5 flex justify-center lg:justify-end">
                <div className="relative w-full max-w-[620px] aspect-[16/10] flex items-center justify-center">
                  <div className="absolute inset-y-0 right-0 w-[88%] bg-purple-100/75 rounded-t-full rounded-b-[180px] -z-10 overflow-hidden">
                    <div className="absolute -top-10 -right-10 w-40 h-40 bg-amber-100/60 rounded-full blur-xl" />
                  </div>

                  <img
                    src={heroFemale}
                    alt="Female learner using laptop"
                    className="w-1/2 h-full object-contain drop-shadow-xl z-10"
                  />

                  <img
                    src={heroMale}
                    alt="Male learner thinking"
                    className="w-1/2 h-full object-contain drop-shadow-xl z-10"
                  />
                </div>
              </div>
            </div>
          </div>
        </section>
        <HowItWorksSection />
        <FeaturesSection />
      </div>
      <Footer setActiveSection={setActiveSection} />
    </div>
  );
}
