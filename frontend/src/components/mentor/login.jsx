import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { API_BASE_URL } from "../../api/config";
import { setAuthSession } from "../../api/auth";

const INPUT_CLASS =
  "w-full px-3 py-3 mb-4 border border-gray-200 rounded-md text-sm outline-none focus:border-purple-500 transition-colors";

export default function MentorLogin() {
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState(
    typeof location.state?.email === "string" ? location.state.email : ""
  );
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [needsVerification, setNeedsVerification] = useState(false);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const infoMessage = location.state?.message || "";

  const apiRoot = API_BASE_URL.replace(/\/+$/, "");

  async function handleLogin(e) {
    e.preventDefault();
    if (loading) return;
    setError("");
    setNeedsVerification(false);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError("Please enter your email address and password.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`${apiRoot}/auth/mentor/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email: trimmedEmail, password }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const fallback =
          res.status >= 500
            ? "Authentication server error. Please check that the backend is running."
            : "Invalid credentials. Please try again.";
        const message = data.message || fallback;
        setError(message);
        if (res.status === 403 && message.toLowerCase().includes("not verified")) {
          setNeedsVerification(true);
        }
        return;
      }

      const mentor = data.user ?? data;
      if (!mentor || (!mentor.id && !mentor.email)) {
        setError("Unexpected response from authentication server. Please try again.");
        return;
      }

      setAuthSession(null, { ...mentor, activeRole: "MENTOR" });
      setSuccess(true);
      navigate("/mentor/dashboard");
    } catch {
      setError("Unable to reach the server. Please check your network connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-black text-white flex items-center justify-center px-4">
      <div className="w-full max-w-sm bg-white text-black p-8 rounded-xl border border-gray-200">
        {success ? (
          <div className="text-center">
            <h1 className="text-2xl font-semibold mb-3">Mentor login successful</h1>
            <p className="text-sm text-gray-500 mb-6">Welcome back!</p>
            <button
              type="button"
              onClick={() => navigate("/mentor/dashboard")}
              className="w-full bg-purple-600 hover:bg-purple-700 text-white py-3 rounded-md text-sm font-medium transition-colors cursor-pointer"
            >
              Go to Mentor Dashboard
            </button>
          </div>
        ) : (
          <form onSubmit={handleLogin}>
            <h1 className="text-2xl font-semibold tracking-tight">Mentor Login</h1>
            <p className="text-sm text-gray-500 mt-2 mb-6">Welcome back! Enter your mentor details.</p>

            {infoMessage && (
              <div
                role="status"
                className="mb-4 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700"
              >
                {infoMessage}
              </div>
            )}

            <input
              type="email"
              autoComplete="email"
              placeholder="Email address"
              value={email}
              disabled={loading}
              onChange={(e) => {
                setEmail(e.target.value);
                if (error) setError("");
                if (needsVerification) setNeedsVerification(false);
              }}
              required
              className={INPUT_CLASS}
            />
            <input
              type="password"
              autoComplete="current-password"
              placeholder="Password"
              value={password}
              disabled={loading}
              onChange={(e) => {
                setPassword(e.target.value);
                if (error) setError("");
              }}
              required
              className="w-full px-3 py-3 mb-2 border border-gray-200 rounded-md text-sm outline-none focus:border-purple-500 transition-colors disabled:bg-gray-50"
            />

            <div className="flex justify-end mb-4">
              <Link
                to="/forgot-password"
                state={{ email: email.trim(), loginPath: "/mentor/login" }}
                className="text-xs text-purple-600 hover:text-purple-700 underline"
              >
                Forgot password?
              </Link>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
              >
                <p>{error}</p>
                {needsVerification && (
                  <button
                    type="button"
                    onClick={() =>
                      navigate("/verify-email", {
                        state: { email: email.trim(), role: "MENTOR" },
                      })
                    }
                    className="mt-2 text-sm font-medium text-purple-700 hover:text-purple-800 underline cursor-pointer"
                  >
                    Verify Email
                  </button>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white py-3 rounded-md text-sm font-medium transition-colors cursor-pointer"
            >
              {loading ? "Logging in..." : "Login"}
            </button>

            <p className="text-sm text-gray-500 text-center mt-6">
              Don&apos;t have an account?{" "}
              <Link to="/mentor/signup" className="text-purple-600 hover:text-purple-700 underline">
                Sign up as a Mentor
              </Link>
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
