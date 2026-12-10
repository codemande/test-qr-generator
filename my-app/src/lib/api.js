import axios from "axios";

const REQUEST_TIMEOUT_MS = 60000;
export const WAKING_MESSAGE_DELAY_MS = 6000;

export const API_URL = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");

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

// Ask the Express backend for a plain black-and-white PNG.
// Resolves to a Blob, or throws an Error with a user-facing message.
export async function fetchServerPng({ url, margin, ecLevel }) {
  if (!API_URL) {
    throw new Error("The server is not configured: VITE_API_URL is missing.");
  }
  try {
    const response = await axios.post(
      `${API_URL}/generate`,
      { url, size: 10, margin, ec_level: ecLevel },
      { responseType: "blob", timeout: REQUEST_TIMEOUT_MS }
    );
    return new Blob([response.data], { type: "image/png" });
  } catch (err) {
    console.error(err);
    throw new Error(await extractErrorMessage(err), { cause: err });
  }
}

export function saveBlob(blob, fileName) {
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}
