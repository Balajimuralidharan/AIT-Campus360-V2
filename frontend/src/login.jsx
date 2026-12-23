
import { useState } from "react";
import {
  ShieldCheck,
  Lock,
  User,
  Eye,
  EyeOff,
  AlertCircle
} from "lucide-react";

const API = "http://127.0.0.1:8001";

function Login({ onLogin }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleLogin(event) {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      const response = await fetch(`${API}/api/auth/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ username, password })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.detail || "Login failed. Check your credentials."
        );
      }

      sessionStorage.setItem("ait_admin_token", data.access_token);
      onLogin(data.access_token, data.username);

    } catch (err) {
      setError(err.message || "Unable to connect to the server.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-logo">
          <ShieldCheck size={34} />
        </div>

        <div className="login-heading">
          <span>AIT ATTENDANCE APP</span>
          <h1>Admin Login</h1>
          <p>Sign in to access your attendance management workspace.</p>
        </div>

        {error && (
          <div className="login-error">
            <AlertCircle size={17} />
            {error}
          </div>
        )}

        <form onSubmit={handleLogin}>
          <label>
            Username
            <div className="login-input">
              <User size={18} />
              <input
                type="text"
                value={username}
                onChange={e => setUsername(e.target.value)}
                placeholder="Enter admin username"
                autoComplete="username"
                required
              />
            </div>
          </label>

          <label>
            Password
            <div className="login-input">
              <Lock size={18} />
              <input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="Enter admin password"
                autoComplete="current-password"
                required
              />
              <button
                type="button"
                className="password-toggle"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </label>

          <button className="login-button" type="submit" disabled={loading}>
            {loading ? "Signing in..." : "Sign in securely"}
          </button>
        </form>

        <div className="login-footer">
          <Lock size={14} />
          Protected administrator access
        </div>
      </div>
    </div>
  );
}

export default Login;
