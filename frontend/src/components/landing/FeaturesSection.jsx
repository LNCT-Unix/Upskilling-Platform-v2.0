import { useNavigate } from "react-router-dom";

const features = [
  {
    title: "Adaptive Assessment",
    description:
      "IRT engine dynamic testing that automatically scales difficulty to reveal real skills.",
  },
  {
    title: "Personalized roadmap",
    description:
      "Custom structured learning graph skipping concepts you have already mastered.",
  },
  {
    title: "Visual skill graph",
    description:
      "Clear topological views of topic dependencies and domain mastery levels.",
  },
  {
    title: "Project verification",
    description:
      "Automated code audits ensuring hands-on project work meets engineering standards.",
  },
  {
    title: "Job Match score",
    description:
      "Real-time readiness index matching verified knowledge against hiring role criteria.",
  },
  {
    title: "Progress Analytics",
    description:
      "Granular metrics tracking study velocity, retention rate, and target readiness.",
  },
];

function FeatureItem({ title, description }) {
  return (
    <article className="flex items-start gap-4">
      <span className="w-2.5 h-2.5 rounded-full bg-[#7056ED] mt-2 shrink-0" />
      <div>
        <h3 className="text-base font-bold text-slate-900 leading-snug">
          {title}
        </h3>
        <p className="text-xs text-slate-500 mt-1 leading-relaxed">
          {description}
        </p>
      </div>
    </article>
  );
}

export default function FeaturesSection() {
  const navigate = useNavigate();
  const leftFeatures = features.slice(0, 3);
  const rightFeatures = features.slice(3);

  return (
    <section id="features" className="py-16 relative scroll-mt-20">
      <div className="max-w-7xl mx-auto px-6 sm:px-10">
        <h2 className="text-3xl sm:text-4xl font-extrabold text-slate-900 text-center mb-12 tracking-tight">
          Features
        </h2>

        <div className="max-w-4xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-x-16 gap-y-8 mb-14">
          <div className="space-y-7">
            {leftFeatures.map((feature) => (
              <FeatureItem key={feature.title} {...feature} />
            ))}
          </div>

          <div className="space-y-7">
            {rightFeatures.map((feature) => (
              <FeatureItem key={feature.title} {...feature} />
            ))}
          </div>
        </div>

        <div className="flex justify-center pb-12">
          <button
            onClick={() => navigate("/login")}
            className="border-2 border-[#7056ED] text-[#7056ED] hover:bg-[#7056ED] hover:text-white font-semibold text-sm px-10 py-3 rounded-full transition-all duration-200 bg-white/50 backdrop-blur-sm"
          >
            Get started
          </button>
        </div>
      </div>

      <div className="absolute bottom-0 left-0 w-72 h-40 bg-amber-100/40 rounded-tr-full blur-3xl -z-10" />
      <div className="absolute bottom-0 right-0 w-80 h-44 bg-purple-100/50 rounded-tl-full blur-3xl -z-10" />
    </section>
  );
}
