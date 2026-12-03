import { useNavigate } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import HeroIllustration from "./HeroIllustration";

export default function HeroSection() {
  const navigate = useNavigate();

  return (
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
            <HeroIllustration />
          </div>
        </div>
      </div>
    </section>
  );
}
