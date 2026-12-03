import heroFemale from "../../assets/hero-female.jpeg";
import heroMale from "../../assets/hero-male.jpeg";

export default function HeroIllustration() {
  return (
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
  );
}
