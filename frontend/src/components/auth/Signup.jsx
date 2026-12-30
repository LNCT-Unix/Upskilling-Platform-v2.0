import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { API_BASE_URL } from "../../api/config";
import AuthLayout from "./AuthLayout";

function Signup() {
  const navigate = useNavigate();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSignup(e) {
    e.preventDefault();
    if (loading) return;
    setError("");

    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    if (!trimmedName || !trimmedEmail) {
      setError("Please fill in your full name and email address.");
      return;
    }
    if (password.length < 8 || password.length > 72) {
      setError("Password must be between 8 and 72 characters.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`${API_BASE_URL}/auth/register`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ fullName: trimmedName, email: trimmedEmail, password }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const message =
          res.status === 503
            ? "We could not send the verification email right now. Please try again in a moment."
            : res.status >= 500
              ? "Server error during registration. Please try again later."
              : data.message || "Registration failed. Please check your details.";
        setError(message);
        return;
      }

      if (data.verificationRequired === false || data.emailVerified === true) {
        navigate("/login", {
          state: {
            email: data.email || trimmedEmail,
            message:
              data.message ||
              "Student role added to your existing account. You can now log in.",
          },
        });
        return;
      }

      navigate("/verify-email", {
        state: {
          email: data.email || trimmedEmail,
          role: data.role || "USER",
          fromRegistration: true,
          message: data.message,
        },
      });
    } catch {
      setError("Unable to reach the server. Please check your network connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout>
      <div className="w-full max-w-sm bg-white text-black p-8 rounded-xl border border-gray-200">
        <form onSubmit={handleSignup}>
          <h1 className="text-2xl font-semibold tracking-tight">Create Account</h1>
          <p className="text-sm text-gray-500 mt-2 mb-6">Enter your details to get started.</p>

          <input
            type="text"
            autoComplete="name"
            placeholder="Full name"
            value={name}
            disabled={loading}
            onChange={(e) => {
              setName(e.target.value);
              if (error) setError("");
            }}
            required
            className="w-full px-3 py-3 mb-4 border border-gray-200 rounded-md text-sm outline-none focus:border-purple-500 transition-colors disabled:bg-gray-50"
          />

          <input
            type="email"
            autoComplete="email"
            placeholder="Enter email"
            value={email}
            disabled={loading}
            onChange={(e) => {
              setEmail(e.target.value);
              if (error) setError("");
            }}
            required
            className="w-full px-3 py-3 mb-4 border border-gray-200 rounded-md text-sm outline-none focus:border-purple-500 transition-colors disabled:bg-gray-50"
          />

          <input
            type="password"
            autoComplete="new-password"
            placeholder="Enter password (min 8 characters)"
            value={password}
            disabled={loading}
            onChange={(e) => {
              setPassword(e.target.value);
              if (error) setError("");
            }}
            required
            minLength={8}
            maxLength={72}
            className="w-full px-3 py-3 mb-4 border border-gray-200 rounded-md text-sm outline-none focus:border-purple-500 transition-colors disabled:bg-gray-50"
          />

          {error && (
            <p role="alert" className="text-sm text-red-500 mb-4">{error}</p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white py-3 rounded-md text-sm font-medium transition-colors cursor-pointer"
          >
            {loading ? "Creating account..." : "Sign Up"}
          </button>

          <p className="text-sm text-gray-500 text-center mt-6">
            Already have an account?{" "}
            <Link to="/login" className="text-purple-600 hover:text-purple-700 underline">
              Login
            </Link>
          </p>

          <div className="mt-6 pt-5 border-t border-gray-200">
            <p className="text-xs text-gray-500 text-center mb-3">
              Want to guide learners?
            </p>
            <Link
              to="/mentor/signup"
              className="block w-full text-center border border-purple-600 text-purple-600 hover:bg-purple-50 py-3 rounded-md text-sm font-semibold transition-colors"
            >
              Sign Up as a Mentor
            </Link>
          </div>
        </form>
      </div>
    </AuthLayout>
  );
}

export default Signup;
