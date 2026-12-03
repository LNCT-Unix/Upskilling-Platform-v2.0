import Navbar from "./Navbar";
import HeroSection from "./HeroSection";
import HowItWorksSection from "./HowItWorksSection";
import FeaturesSection from "./FeaturesSection";
import Footer from "./Footer";
import useActiveSection from "../Hooks/useActiveSection";

export default function Landing() {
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
        <HeroSection />
        <HowItWorksSection />
        <FeaturesSection />
      </div>
      <Footer setActiveSection={setActiveSection} />
    </div>
  );
}
