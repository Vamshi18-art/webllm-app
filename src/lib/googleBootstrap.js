// ─── googleBootstrap.js ───────────────────────────────────────────────────────
// Shared Google API + GIS loader. Call initGoogleApis() once; safe to call many times.
// ─────────────────────────────────────────────────────────────────────────────
 
const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || "";
const GOOGLE_API_KEY   = import.meta.env.VITE_GOOGLE_API_KEY   || "";
 
const DISCOVERY_DOCS = [
  "https://www.googleapis.com/discovery/v1/apis/calendar/v3/rest",
  "https://www.googleapis.com/discovery/v1/apis/gmail/v1/rest",
];
 
let _initPromise = null;   // singleton promise — resolves once both scripts + gapi are ready
let _gisReady    = false;  // google.accounts.oauth2 is available
 
// ─── loadScript ──────────────────────────────────────────────────────────────
function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) {
      resolve();
      return;
    }
    const s = document.createElement("script");
    s.src   = src;
    s.async = true;
    s.defer = true;
    s.onload  = resolve;
    s.onerror = () => reject(new Error(`Failed to load script: ${src}`));
    document.head.appendChild(s);
  });
}
 
// ─── initGoogleApis ──────────────────────────────────────────────────────────
// Safe to call multiple times — only inits once.
export async function initGoogleApis() {
  if (_initPromise) return _initPromise;
 
  _initPromise = (async () => {
    if (!GOOGLE_CLIENT_ID || !GOOGLE_API_KEY) {
      throw new Error(
        "Google not configured. Add VITE_GOOGLE_CLIENT_ID and VITE_GOOGLE_API_KEY to your .env file."
      );
    }
 
    // Load both scripts in parallel
    await Promise.all([
      loadScript("https://apis.google.com/js/api.js"),
      loadScript("https://accounts.google.com/gsi/client"),
    ]);
 
    // Wait for window.gapi to be defined (sometimes takes a tick after script load)
    await new Promise((resolve) => {
      const check = () => (window.gapi ? resolve() : setTimeout(check, 30));
      check();
    });
 
    // Wait for window.google.accounts to be defined
    await new Promise((resolve) => {
      const check = () =>
        window.google?.accounts?.oauth2 ? resolve() : setTimeout(check, 30);
      check();
    });
 
    // Load gapi client and init with API key + discovery docs
    await new Promise((resolve, reject) => {
      window.gapi.load("client", async () => {
        try {
          await window.gapi.client.init({
            apiKey: GOOGLE_API_KEY,
            discoveryDocs: DISCOVERY_DOCS,
          });
          resolve();
        } catch (err) {
          reject(new Error("gapi.client.init failed: " + (err?.message || err)));
        }
      });
    });
 
    _gisReady = true;
    console.log("[googleBootstrap] Google APIs ready.");
    return true;
  })();
 
  // If init fails, reset so it can be retried
  _initPromise.catch(() => {
    _initPromise = null;
    _gisReady    = false;
  });
 
  return _initPromise;
}
 
// ─── createTokenClient ───────────────────────────────────────────────────────
// Creates a GIS token client for the given scope.
// callback(tokenResponse) is called after the user grants access.
export function createTokenClient(scope, callback) {
  if (!GOOGLE_CLIENT_ID) {
    throw new Error("Missing VITE_GOOGLE_CLIENT_ID in .env");
  }
  if (!window.google?.accounts?.oauth2) {
    throw new Error(
      "Google Identity Services not loaded yet. Call initGoogleApis() first."
    );
  }
  return window.google.accounts.oauth2.initTokenClient({
    client_id: GOOGLE_CLIENT_ID,
    scope,
    callback,
  });
}
 
export function isGoogleConfigured() {
  return Boolean(GOOGLE_CLIENT_ID && GOOGLE_API_KEY);
}