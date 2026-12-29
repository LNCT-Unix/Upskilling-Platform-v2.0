import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { API_BASE_URL } from "../../api/config";
import { apiFetch, setAuthSession } from "../../api/auth";

const INPUT_CLASS =
  "w-full px-3 py-3 mb-4 border border-gray-200 rounded-md text-sm outline-none focus:border-purple-500 transition-colors";

const RESEND_COOLDOWN_SECONDS = 60;

export default function VerifyEmail() {
  const navigate = useNavigate();
  const location = useLocation();
  const navState = location.state || {};

  const initialEmail = typeof navState.email === "string" ? navState.email : "";
  const initialRole = typeof navState.role === "string" ? navState.role : "USER";
  const initialCooldown = navState.fromRegistration ? RESEND_COOLDOWN_SECONDS : 0;

  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState("");
  const [cooldown, setCooldown] = useState(initialCooldown);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState("");
  const [statusMessage, setStatusMessage] = useState(
    navState.message || ""
  );

  const apiRoot = API_BASE_URL.replace(/\/+$/, "");

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  async function handleVerify(e) {
    e.preventDefault();
    if (loading) return;
    setError("");
    setStatusMessage("");

    const trimmedEmail = email.trim();
    const trimmedCode = code.trim();
    if (!trimmedEmail) {
      setError("Please enter your email address.");
      return;
    }
    if (!/^\d{6}$/.test(trimmedCode)) {
      setError("Please enter the 6-digit verification code.");
      return;
    }

    setLoading(true);
    try {
      const res = await apiFetch(`${apiRoot}/auth/verify-email`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmedEmail, code: trimmedCode }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message || "Invalid or expired verification code.");
        return;
      }

      const user = data.user ?? data;
      if (!user || (!user.id && !user.email)) {
        setError("Unexpected response from authentication server. Please try again.");
        return;
      }

      setAuthSession(null, user);
      if (user.role === "MENTOR") {
        localStorage.setItem("mentor_user", JSON.stringify(user));
        navigate("/mentor/dashboard", { replace: true });
      } else {
        navigate("/dashboard", { replace: true });
      }
    } catch {
      setError("Something went wrong. Please check your network and try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleResend() {
    if (resending || cooldown > 0) return;
    setError("");
    setStatusMessage("");

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError("Please enter your email address first.");
      return;
    }

    setResending(true);
    try {
      const res = await apiFetch(`${apiRoot}/auth/resend-verification`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmedEmail }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message || "Unable to resend verification code. Please try again later.");
        return;
      }

      setStatusMessage(
        data.message || "If an unverified account exists for this email, a verification code has been sent."
      );
      setCooldown(RESEND_COOLDOWN_SECONDS);
    } catch {
      setError("Something went wrong. Please check your network and try again.");
    } finally {
      setResending(false);
    }
  }

  const loginPath = initialRole === "MENTOR" ? "/mentor/login" : "/login";

  return (
    <div className="min-h-screen bg-black text-white flex items-center justify-center px-4">
      <div className="w-full max-w-sm bg-white text-black p-8 rounded-xl border border-gray-200">
        <form onSubmit={handleVerify}>
          <h1 className="text-2xl font-semibold tracking-tight">
            Verify Your Email
          </h1>
          <p className="text-sm text-gray-500 mt-2 mb-6">
            {email
              ? `Enter the 6-digit code sent to ${email}.`
              : "Enter your email and the 6-digit verification code."}
          </p>

          <input
            type="email"
            placeholder="Email address"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            className={INPUT_CLASS}
          />

          <input
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            placeholder="6-digit code"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            required
            className={`${INPUT_CLASS} tracking-widest text-center font-mono text-base`}
          />

          {statusMessage && (
            <p className="text-sm text-emerald-600 mb-4">{statusMessage}</p>
          )}
          {error && <p className="text-sm text-red-500 mb-4">{error}</p>}

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white py-3 rounded-md text-sm font-medium transition-colors cursor-pointer"
          >
            {loading ? "Verifying..." : "Verify"}
          </button>
        </form>

        <div className="mt-4 text-center">
          <button
            type="button"
            onClick={handleResend}
            disabled={resending || cooldown > 0}
            className="text-sm text-purple-600 hover:text-purple-700 disabled:text-gray-400 disabled:cursor-not-allowed underline cursor-pointer"
          >
            {resending
              ? "Sending..."
              : cooldown > 0
                ? `Resend OTP in ${cooldown}s`
                : "Resend OTP"}
          </button>
        </div>

        <p className="text-sm text-gray-500 text-center mt-6">
          Back to{" "}
          <Link to={loginPath} className="text-purple-600 hover:text-purple-700 underline">
            Login
          </Link>
        </p>
      </div>
    </div>
  );
}
