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
  const [fieldErrors, setFieldErrors] = useState({});
  const [showLoginHint, setShowLoginHint] = useState(false);
  const [loading, setLoading] = useState(false);

  const apiRoot = API_BASE_URL.replace(/\/+$/, "");

  function mapRegistrationError(status, data) {
    const rawMessage = typeof data?.message === "string" ? data.message.trim() : "";
    const lower = rawMessage.toLowerCase();

    if (status === 400 && data?.fieldErrors && typeof data.fieldErrors === "object") {
      return {
        message: "Please fix the highlighted fields and try again.",
        fields: data.fieldErrors,
        loginHint: false,
      };
    }
    if (status === 401 || lower.includes("incorrect password")) {
      return {
        message:
          rawMessage ||
          "An account with this email already exists. Enter your existing account password to add the mentor role.",
        fields: { password: "Password does not match your existing account." },
        loginHint: false,
      };
    }
    if (status === 409) {
      if (lower.includes("already registered as a mentor") || lower.includes("already exists")) {
        return {
          message:
            rawMessage ||
            "An account with this email already exists. Log in to your existing account and activate Mentor access from your Profile.",
          fields: {},
          loginHint: true,
        };
      }
      return {
        message: rawMessage || "Unable to register with this email.",
        fields: {},
        loginHint: false,
      };
    }
    if (status === 503) {
      return {
        message:
          "We could not send the verification email right now. Please try again in a moment.",
        fields: {},
        loginHint: false,
      };
    }
    if (status >= 500) {
      return {
        message: "Server error during registration. Please try again later.",
        fields: {},
        loginHint: false,
      };
    }
    return {
      message: rawMessage || "Mentor registration failed. Please check your details and try again.",
      fields: {},
      loginHint: false,
    };
  }

  async function handleSignup(e) {
    e.preventDefault();
    if (loading) return;
    setError("");
    setFieldErrors({});
    setShowLoginHint(false);

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();
    const nextFieldErrors = {};
    if (!trimmedName) {
      nextFieldErrors.fullName = "Full name is required.";
    }
    if (!trimmedEmail) {
      nextFieldErrors.email = "Email address is required.";
    }
    if (password.length < 8 || password.length > 72) {
      nextFieldErrors.password = "Password must be between 8 and 72 characters.";
    }
    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      setError("Please fix the highlighted fields and try again.");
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
        const mapped = mapRegistrationError(res.status, data);
        setError(mapped.message);
        setFieldErrors(mapped.fields);
        setShowLoginHint(mapped.loginHint);
        return;
      }

      if (data.verificationRequired === false) {
        navigate("/mentor/login", {
          state: {
            email: data.email || trimmedEmail,
            message:
              data.message ||
              "Mentor role added to your existing account. You can now log in as a mentor.",
          },
        });
        return;
      }

      navigate("/verify-email", {
        state: {
          email: data.email || trimmedEmail,
          role: data.role || "MENTOR",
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
    <div className="min-h-screen bg-black text-white flex items-center justify-center px-4">
      <div className="w-full max-w-sm bg-white text-black p-8 rounded-xl border border-gray-200">
        <form onSubmit={handleSignup}>
          <h1 className="text-2xl font-semibold tracking-tight">Create Your Mentor Account</h1>
          <p className="text-sm text-gray-500 mt-2 mb-6">
            New to the platform or already a student? Enter your details to register as a mentor.
          </p>

          <input
            type="text"
            autoComplete="name"
            placeholder="Full name"
            value={fullName}
            disabled={loading}
            onChange={(e) => {
              setFullName(e.target.value);
              if (error) setError("");
              if (fieldErrors.fullName) setFieldErrors((f) => ({ ...f, fullName: "" }));
            }}
            required
            className={INPUT_CLASS}
          />
          {fieldErrors.fullName && (
            <p className="text-xs text-red-600 -mt-3 mb-3">{fieldErrors.fullName}</p>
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
              if (fieldErrors.email) setFieldErrors((f) => ({ ...f, email: "" }));
            }}
            required
            className={INPUT_CLASS}
          />
          {fieldErrors.email && (
            <p className="text-xs text-red-600 -mt-3 mb-3">{fieldErrors.email}</p>
          )}
          <input
            type="password"
            autoComplete="new-password"
            placeholder="Password (min 8 characters)"
            value={password}
            disabled={loading}
            onChange={(e) => {
              setPassword(e.target.value);
              if (error) setError("");
              if (fieldErrors.password) setFieldErrors((f) => ({ ...f, password: "" }));
            }}
            required
            minLength={8}
            maxLength={72}
            className={INPUT_CLASS}
          />
          {fieldErrors.password && (
            <p className="text-xs text-red-600 -mt-3 mb-3">{fieldErrors.password}</p>
          )}

          {error && (
            <div
              role="alert"
              className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
            >
              <p>{error}</p>
              {showLoginHint && (
                <Link
                  to="/mentor/login"
                  state={{ email: email.trim() }}
                  className="mt-1 inline-block font-medium text-purple-700 underline hover:text-purple-800"
                >
                  Go to Mentor Login
                </Link>
              )}
            </div>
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
            <Link to="/mentor/login" className="text-purple-600 hover:text-purple-700 underline">
              Login as a Mentor
            </Link>
          </p>
        </form>
      </div>
    </div>
  );
}
