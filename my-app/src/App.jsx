import { useState } from "react";
import "./App.css";
import axios from "axios";

const REQUEST_TIMEOUT_MS = 60000;
const WAKING_MESSAGE_DELAY_MS = 6000;

// Add https:// when the user typed a bare domain like "google.com"
function normalizeUrl(input) {
  const trimmed = input.trim();
  if (!trimmed) return "";
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

function isValidUrl(value) {
  try {
    const u = new URL(value);
    if (u.protocol !== "http:" && u.protocol !== "https:") return false;
    return u.hostname === "localhost" || u.hostname.includes(".");
  } catch {
    return false;
  }
}

// With responseType "blob", error bodies arrive as Blobs: read them as text/JSON
async function extractErrorMessage(err) {
  if (err.code === "ECONNABORTED") {
    return "The server took too long to respond. Please try again in a moment.";
  }
  if (err.response) {
    const data = err.response.data;
    try {
      const text = data instanceof Blob ? await data.text() : String(data ?? "");
      const parsed = JSON.parse(text);
      if (parsed.error) return parsed.error;
    } catch {
      // body was not JSON; fall through
    }
    return `Request failed (status ${err.response.status}).`;
  }
  return "Could not reach the server. Check your connection and try again.";
}

function App() {
  const [url, setUrl] = useState("");
  const [size, setSize] = useState(5);
  const [margin, setMargin] = useState(4);
  const [ecLevel, setEcLevel] = useState("M");
  const [qrSrc, setQrSrc] = useState("");
  const [darkMode, setDarkMode] = useState(false);
  const [loading, setLoading] = useState(false);
  const [waking, setWaking] = useState(false);
  const [error, setError] = useState("");

  const handleGenerate = async (e) => {
    e?.preventDefault();
    if (loading) return;

    const normalized = normalizeUrl(url);
    if (!normalized) {
      setError("Please enter a URL.");
      return;
    }
    if (!isValidUrl(normalized)) {
      setError("That doesn't look like a valid URL. Try something like example.com");
      return;
    }

    const API_URL = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");
    if (!API_URL) {
      setError("The app is not configured: VITE_API_URL is missing.");
      return;
    }

    setError("");
    setLoading(true);
    setWaking(false);
    // Render free tier sleeps when idle; explain the delay if it's slow
    const wakingTimer = setTimeout(() => setWaking(true), WAKING_MESSAGE_DELAY_MS);

    try {
      const response = await axios.post(
        `${API_URL}/generate`,
        { url: normalized, size, margin, ec_level: ecLevel },
        { responseType: "blob", timeout: REQUEST_TIMEOUT_MS }
      );
      const imageUrl = URL.createObjectURL(
        new Blob([response.data], { type: "image/png" })
      );
      setQrSrc((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return imageUrl;
      });
    } catch (err) {
      console.error(err);
      setError(await extractErrorMessage(err));
    } finally {
      clearTimeout(wakingTimer);
      setLoading(false);
      setWaking(false);
    }
  };

  const year = new Date().getFullYear();

  return (
    <div className={`app ${darkMode ? "dark" : ""}`}>
      <h1>QR Code Generator</h1>

      {/* Dark mode toggle button */}
      <button onClick={() => setDarkMode(!darkMode)}>
        {darkMode ? "☀️ Light Mode" : "🌙 Dark Mode"}
      </button>

      <label>Enter URL</label>
      <input
        type="text"
        inputMode="url"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && handleGenerate(e)}
        placeholder="https://example.com"
      />

      <label>Size</label>
      <input
        type="number"
        value={size}
        onChange={(e) => setSize(Number(e.target.value))}
        min="1"
      />

      <label>Margin</label>
      <input
        type="number"
        value={margin}
        onChange={(e) => setMargin(Number(e.target.value))}
        min="0"
      />

      <label>Error Correction Level</label>
      <select value={ecLevel} onChange={(e) => setEcLevel(e.target.value)}>
        <option value="L">L (Low)</option>
        <option value="M">M (Medium)</option>
        <option value="Q">Q (Quartile)</option>
        <option value="H">H (High)</option>
      </select>

      <button onClick={handleGenerate} disabled={loading}>
        {loading ? "Generating..." : "Generate QR"}
      </button>

      {waking && (
        <p className="status" role="status">
          Waking up the server (free hosting sleeps when idle). This can take up
          to a minute on the first request...
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {qrSrc && (
        <div className="qr-container">
          <h3>Your QR Code:</h3>
          <img src={qrSrc} alt="QR Code" />
        </div>
      )}

      <footer>
        <p>Copyright &copy; {year} Codemande Tech</p>
      </footer>
    </div>
  );
}

export default App;