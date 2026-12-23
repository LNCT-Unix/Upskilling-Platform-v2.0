import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { API_BASE_URL } from "../../api/config";

const INPUT_CLASS =
  "w-full px-3 py-3 mb-4 border border-gray-200 rounded-md text-sm outline-none focus:border-purple-500 transition-colors";

export default function MentorSignup() {
  const navigate = useNavigate();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);

  const apiRoot = API_BASE_URL.replace(/\/+$/, "");

  async function handleSignup(e) {
    e.preventDefault();
    setError("");

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();
    if (!trimmedName || !trimmedEmail) {
      setError("Please fill in your full name and email address.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`${apiRoot}/auth/mentor/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName: trimmedName, email: trimmedEmail, password }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message || "Mentor registration failed. Please check your details.");
        return;
      }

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
            <h1 className="text-2xl font-semibold mb-3">Mentor signup successful</h1>
            <p className="text-sm text-gray-500 mb-6">Your mentor account has been created.</p>
            <button
              type="button"
              onClick={() => navigate("/mentor/login")}
              className="w-full bg-purple-600 hover:bg-purple-700 text-white py-3 rounded-md text-sm font-medium transition-colors cursor-pointer"
            >
              Go to Mentor Login
            </button>
          </div>
        ) : (
          <form onSubmit={handleSignup}>
            <h1 className="text-2xl font-semibold tracking-tight">Create Your Mentor Account</h1>
            <p className="text-sm text-gray-500 mt-2 mb-6">Enter your details to get started.</p>

            <input
              type="text"
              placeholder="Full name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
              className={INPUT_CLASS}
            />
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
              placeholder="Password (min 8 characters)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
              className={INPUT_CLASS}
            />

            {error && <p className="text-sm text-red-500 mb-4">{error}</p>}

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white py-3 rounded-md text-sm font-medium transition-colors cursor-pointer"
            >
              {loading ? "Creating account..." : "Sign Up"}
            </button>

            <p className="text-sm text-gray-500 text-center mt-6">
              Already have an account?{" "}
              <Link to="/mentor/login" className="text-purple-600 hover:text-purple-700 underline">
                Login as a Mentor
              </Link>
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
