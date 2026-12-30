import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { API_BASE_URL } from "../../api/config";
import { apiFetch, hasRole, setAuthSession } from "../../api/auth";

const INPUT_CLASS =
  "w-full px-3 py-3 mb-4 border border-gray-200 rounded-md text-sm outline-none focus:border-purple-500 transition-colors disabled:bg-gray-50";

const OTP_BOX_CLASS =
  "h-12 w-10 sm:w-11 border border-gray-200 rounded-md text-center font-mono text-lg font-semibold text-black outline-none focus:border-purple-500 transition-colors disabled:bg-gray-50";

const RESEND_COOLDOWN_SECONDS = 60;
const OTP_LENGTH = 6;

export default function VerifyEmail() {
  const navigate = useNavigate();
  const location = useLocation();
  const navState = location.state || {};

  const initialEmail = typeof navState.email === "string" ? navState.email : "";
  const initialRole = typeof navState.role === "string" ? navState.role : "USER";
  const initialCooldown = navState.fromRegistration ? RESEND_COOLDOWN_SECONDS : 0;

  const [email, setEmail] = useState(initialEmail);
  const [digits, setDigits] = useState(() => Array(OTP_LENGTH).fill(""));
  const [cooldown, setCooldown] = useState(initialCooldown);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState("");
  const [statusMessage, setStatusMessage] = useState(navState.message || "");

  const otpRefs = useRef([]);
  const emailRef = useRef(null);
  const apiRoot = API_BASE_URL.replace(/\/+$/, "");

  useEffect(() => {
    if (initialEmail) {
      otpRefs.current[0]?.focus();
    } else {
      emailRef.current?.focus();
    }
  }, [initialEmail]);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const code = digits.join("");

  function handleDigitChange(index, rawValue) {
    if (loading) return;
    setError("");
    const cleaned = rawValue.replace(/\D/g, "");

    if (!cleaned) {
      setDigits((prev) => {
        const next = [...prev];
        next[index] = "";
        return next;
      });
      return;
    }

    // Handle multi-digit input (e.g. mobile SMS/email autofill or paste into input)
    if (cleaned.length > 1) {
      applyOtpDigits(index, cleaned);
      return;
    }

    setDigits((prev) => {
      const next = [...prev];
      next[index] = cleaned;
      return next;
    });

    if (index < OTP_LENGTH - 1) {
      otpRefs.current[index + 1]?.focus();
    }
  }

  function applyOtpDigits(startIndex, rawDigits) {
    const chars = rawDigits.replace(/\D/g, "").slice(0, OTP_LENGTH).split("");
    if (chars.length === 0) return;

    setDigits((prev) => {
      const next = [...prev];
      const offset = chars.length === OTP_LENGTH ? 0 : startIndex;
      for (let i = 0; i < chars.length && offset + i < OTP_LENGTH; i += 1) {
        next[offset + i] = chars[i];
      }
      return next;
    });

    const targetIndex =
      chars.length === OTP_LENGTH
        ? OTP_LENGTH - 1
        : Math.min(startIndex + chars.length, OTP_LENGTH - 1);
    otpRefs.current[targetIndex]?.focus();
  }

  function handleDigitPaste(index, e) {
    const pasted = e.clipboardData?.getData("text") || "";
    const cleaned = pasted.replace(/\D/g, "");
    if (!cleaned) return;
    e.preventDefault();
    setError("");
    applyOtpDigits(index, cleaned);
  }

  function handleDigitKeyDown(index, e) {
    if (e.key === "Backspace") {
      if (!digits[index] && index > 0) {
        e.preventDefault();
        setDigits((prev) => {
          const next = [...prev];
          next[index - 1] = "";
          return next;
        });
        otpRefs.current[index - 1]?.focus();
      }
      return;
    }
    if (e.key === "ArrowLeft" && index > 0) {
      e.preventDefault();
      otpRefs.current[index - 1]?.focus();
      return;
    }
    if (e.key === "ArrowRight" && index < OTP_LENGTH - 1) {
      e.preventDefault();
      otpRefs.current[index + 1]?.focus();
      return;
    }
    if (e.key === "Home") {
      e.preventDefault();
      otpRefs.current[0]?.focus();
      return;
    }
    if (e.key === "End") {
      e.preventDefault();
      otpRefs.current[OTP_LENGTH - 1]?.focus();
    }
  }

  async function handleVerify(e) {
    e.preventDefault();
    if (loading) return;
    setError("");
    setStatusMessage("");

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError("Please enter your email address.");
      emailRef.current?.focus();
      return;
    }
    if (!/^\d{6}$/.test(code)) {
      setError("Please enter the complete 6-digit verification code.");
      const firstEmpty = digits.findIndex((d) => !d);
      otpRefs.current[firstEmpty >= 0 ? firstEmpty : 0]?.focus();
      return;
    }

    setLoading(true);
    try {
      const res = await apiFetch(`${apiRoot}/auth/verify-email`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmedEmail, code }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const message =
          res.status >= 500
            ? "Verification server error. Please try again in a moment."
            : data.message || "Invalid or expired verification code.";
        setError(message);
        return;
      }

      const user = data.user ?? data;
      if (!user || (!user.id && !user.email)) {
        setError("Unexpected response from authentication server. Please try again.");
        return;
      }

      setAuthSession(null, user);
      if (hasRole(user, "MENTOR") && !hasRole(user, "USER")) {
        navigate("/mentor/dashboard", { replace: true });
      } else if (hasRole(user, "MENTOR") && initialRole === "MENTOR") {
        navigate("/mentor/dashboard", { replace: true });
      } else {
        navigate("/dashboard", { replace: true });
      }
    } catch {
      setError("Unable to reach the server. Please check your network and try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleResend() {
    if (resending || cooldown > 0 || loading) return;
    setError("");
    setStatusMessage("");

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError("Please enter your email address first.");
      emailRef.current?.focus();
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
        setError(
          res.status >= 500
            ? "Unable to send verification code right now. Please try again later."
            : data.message || "Unable to resend verification code. Please try again later."
        );
        return;
      }

      setDigits(Array(OTP_LENGTH).fill(""));
      setStatusMessage(
        data.message || "If an unverified account exists for this email, a verification code has been sent."
      );
      setCooldown(RESEND_COOLDOWN_SECONDS);
      otpRefs.current[0]?.focus();
    } catch {
      setError("Unable to reach the server. Please check your network and try again.");
    } finally {
      setResending(false);
    }
  }

  const loginPath = initialRole === "MENTOR" ? "/mentor/login" : "/login";

  return (
    <div className="min-h-screen bg-black text-white flex items-center justify-center px-4">
      <div className="w-full max-w-sm bg-white text-black p-8 rounded-xl border border-gray-200">
        <form onSubmit={handleVerify} noValidate>
          <h1 className="text-2xl font-semibold tracking-tight">
            Verify Your Email
          </h1>
          <p className="text-sm text-gray-500 mt-2 mb-6">
            {email
              ? `Enter the 6-digit code sent to ${email}.`
              : "Enter your email and the 6-digit verification code."}
          </p>

          <input
            ref={emailRef}
            type="email"
            autoComplete="email"
            placeholder="Email address"
            value={email}
            disabled={loading || resending}
            onChange={(e) => {
              setEmail(e.target.value);
              if (error) setError("");
            }}
            required
            className={INPUT_CLASS}
          />

          <div
            role="group"
            aria-label="6-digit verification code"
            className="flex items-center justify-between gap-1.5 sm:gap-2 mb-4"
          >
            {digits.map((digit, index) => (
              <input
                key={index}
                ref={(el) => {
                  otpRefs.current[index] = el;
                }}
                type="text"
                inputMode="numeric"
                pattern="\d*"
                autoComplete={index === 0 ? "one-time-code" : "off"}
                aria-label={`OTP digit ${index + 1} of ${OTP_LENGTH}`}
                maxLength={index === 0 ? OTP_LENGTH : 1}
                value={digit}
                disabled={loading}
                onChange={(e) => handleDigitChange(index, e.target.value)}
                onKeyDown={(e) => handleDigitKeyDown(index, e)}
                onPaste={(e) => handleDigitPaste(index, e)}
                onFocus={(e) => e.target.select()}
                className={OTP_BOX_CLASS}
              />
            ))}
          </div>

          {statusMessage && (
            <p role="status" className="text-sm text-emerald-600 mb-4">
              {statusMessage}
            </p>
          )}
          {error && (
            <p role="alert" className="text-sm text-red-500 mb-4">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading || resending}
            className="w-full bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white py-3 rounded-md text-sm font-medium transition-colors cursor-pointer"
          >
            {loading ? "Verifying..." : "Verify"}
          </button>
        </form>

        <div className="mt-4 text-center">
          <button
            type="button"
            onClick={handleResend}
            disabled={resending || cooldown > 0 || loading}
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
