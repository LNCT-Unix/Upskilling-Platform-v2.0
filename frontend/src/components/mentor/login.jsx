import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { API_BASE_URL } from "../../api/config";

const INPUT_CLASS =
  "w-full px-3 py-3 mb-4 border border-gray-200 rounded-md text-sm outline-none focus:border-purple-500 transition-colors";

export default function MentorLogin() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);

  const apiRoot = API_BASE_URL.replace(/\/+$/, "");

  async function handleLogin(e) {
    e.preventDefault();
    setError("");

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
        setError(data.message || fallback);
        return;
      }

      const mentor = data.user ?? data;
      if (!mentor || (!mentor.id && !mentor.email)) {
        setError("Unexpected response from authentication server. Please try again.");
        return;
      }

      localStorage.setItem("mentor_user", JSON.stringify(mentor));
      setSuccess(true);
    } catch {
      setError("Something went wrong. Please check your network and try again.");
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

            <input
              type="email"
              placeholder="Email address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className={INPUT_CLASS}
            />
            <input
              type="password"
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className={INPUT_CLASS}
            />

            {error && <p className="text-sm text-red-500 mb-4">{error}</p>}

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
