import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { API_BASE_URL } from "../../api/config";
import { apiFetch } from "../../api/auth";

const INPUT_CLASS =
  "w-full px-3 py-3 mb-4 border border-gray-200 rounded-md text-sm outline-none focus:border-purple-500 transition-colors";

export default function ForgotPassword() {
  const navigate = useNavigate();
  const location = useLocation();
  const loginPath = location.state?.loginPath || "/login";

  const [step, setStep] = useState(1);
  const [email, setEmail] = useState(location.state?.email || "");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [infoMessage, setInfoMessage] = useState("");

  const apiRoot = API_BASE_URL.replace(/\/+$/, "");

  async function handleRequestOtp(e) {
    e.preventDefault();
    if (loading) return;
    setError("");
    setInfoMessage("");

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError("Please enter your email address.");
      return;
    }

    setLoading(true);
    try {
      const res = await apiFetch(`${apiRoot}/auth/password/forgot`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmedEmail }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message || "Unable to process password reset request.");
        return;
      }

      setEmail(trimmedEmail);
      setInfoMessage(
        data.message || "If an eligible account exists for this email, a password reset code has been sent."
      );
      setStep(2);
    } catch {
      setError("Something went wrong. Please check your network and try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleResetPassword(e) {
    e.preventDefault();
    if (loading) return;
    setError("");

    const trimmedCode = code.trim();
    if (!/^\d{6}$/.test(trimmedCode)) {
      setError("Please enter the 6-digit reset code.");
      return;
    }
    if (newPassword.length < 8 || newPassword.length > 72) {
      setError("Password must be between 8 and 72 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      const res = await apiFetch(`${apiRoot}/auth/password/reset`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          code: trimmedCode,
          newPassword,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message || "Failed to reset password. Please check your code and try again.");
        return;
      }

      navigate(loginPath, {
        replace: true,
        state: {
          message: data.message || "Password has been reset successfully. Please log in.",
        },
      });
    } catch {
      setError("Something went wrong. Please check your network and try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-black text-white flex items-center justify-center px-4">
      <div className="w-full max-w-sm bg-white text-black p-8 rounded-xl border border-gray-200">
        {step === 1 ? (
          <form onSubmit={handleRequestOtp}>
            <h1 className="text-2xl font-semibold tracking-tight">
              Forgot Password
            </h1>
            <p className="text-sm text-gray-500 mt-2 mb-6">
              Enter your email address to receive a password reset code.
            </p>

            <input
              type="email"
              placeholder="Email address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className={INPUT_CLASS}
            />

            {error && <p className="text-sm text-red-500 mb-4">{error}</p>}

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white py-3 rounded-md text-sm font-medium transition-colors cursor-pointer"
            >
              {loading ? "Sending code..." : "Send Reset Code"}
            </button>
          </form>
        ) : (
          <form onSubmit={handleResetPassword}>
            <h1 className="text-2xl font-semibold tracking-tight">
              Reset Password
            </h1>
            <p className="text-sm text-gray-500 mt-2 mb-4">
              Enter the 6-digit code sent to {email} and your new password.
            </p>

            {infoMessage && (
              <p className="text-sm text-emerald-600 mb-4">{infoMessage}</p>
            )}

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

            <input
              type="password"
              placeholder="New password (8-72 characters)"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
              minLength={8}
              maxLength={72}
              className={INPUT_CLASS}
            />

            <input
              type="password"
              placeholder="Confirm new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              minLength={8}
              maxLength={72}
              className={INPUT_CLASS}
            />

            {error && <p className="text-sm text-red-500 mb-4">{error}</p>}

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white py-3 rounded-md text-sm font-medium transition-colors cursor-pointer"
            >
              {loading ? "Resetting password..." : "Reset Password"}
            </button>

            <div className="mt-4 text-center">
              <button
                type="button"
                onClick={() => {
                  setStep(1);
                  setError("");
                }}
                className="text-sm text-purple-600 hover:text-purple-700 underline cursor-pointer"
              >
                Use a different email
              </button>
            </div>
          </form>
        )}

        <p className="text-sm text-gray-500 text-center mt-6">
          Remembered your password?{" "}
          <Link to={loginPath} className="text-purple-600 hover:text-purple-700 underline">
            Back to Login
          </Link>
        </p>
      </div>
    </div>
  );
}
