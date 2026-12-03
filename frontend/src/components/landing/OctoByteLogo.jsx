import logo from "../../assets/octobyte-logo.jpeg";

export default function OctoByteLogo() {
  return (
    <div className="flex items-center gap-3 select-none">
      <img
        src={logo}
        alt="OctoByte Logo"
        className="h-12 w-auto object-contain"
      />
    </div>
  );
}
