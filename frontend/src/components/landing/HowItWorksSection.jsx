const steps = [
  {
    number: "01",
    title: "Take diagnostic test",
    description:
      "Adaptive AI assessment to accurately pinpoint your knowledge gaps.",
  },
  {
    number: "02",
    title: "Check your skill graph",
    description:
      "Visual graph highlighting your strengths and missing prerequisites.",
  },
  {
    number: "03",
    title: "Get your roadmap",
    description:
      "Structured learning DAG mapped step-by-step to your goals.",
  },
  {
    number: "04",
    title: "Learn & verify",
    description:
      "Complete interactive modules and verify project code quality.",
  },
  {
    number: "05",
    title: "Match to jobs",
    description:
      "Connect directly with opportunities based on verified skill proof.",
  },
];

function StepCard({ number, title, description }) {
  return (
    <article className="bg-white/80 backdrop-blur-sm p-6 rounded-2xl border border-purple-100 shadow-sm hover:border-purple-300 hover:shadow-md transition-all">
      <span className="text-2xl font-bold text-[#7056ED] block mb-3">
        {number}
      </span>
      <h3 className="text-base font-bold text-slate-900 mb-1.5 leading-snug">
        {title}
      </h3>
      <p className="text-xs text-slate-500 leading-relaxed font-normal">
        {description}
      </p>
    </article>
  );
}

export default function HowItWorksSection() {
  return (
    <section id="how-it-works" className="py-16 scroll-mt-20">
      <div className="max-w-7xl mx-auto px-6 sm:px-10">
        <h2 className="text-3xl sm:text-4xl font-extrabold text-slate-900 text-center mb-12 tracking-tight">
          How it works
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {steps.map((step) => (
            <StepCard key={step.number} {...step} />
          ))}
        </div>
      </div>
    </section>
  );
}
