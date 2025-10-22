let sessionId = null;

if (typeof window !== "undefined") {
  try {
    sessionId = window.localStorage.getItem("sessionId");
  } catch {
    sessionId = null;
  }
}

function persistSessionId(value) {
  sessionId = value || null;
  if (typeof window === "undefined") {
    return;
  }
  try {
    if (sessionId) {
      window.localStorage.setItem("sessionId", sessionId);
    } else {
      window.localStorage.removeItem("sessionId");
    }
  } catch {
    // ignore storage errors (private mode, etc.)
  }
}

export function setSessionId(value) {
  persistSessionId(value);
}

export function getSessionId() {
  return sessionId;
}

export async function api(url, options = {}) {
  const hasBody = options.body !== undefined && options.body !== null;
  const headers = {
    ...(hasBody ? { "Content-Type": "application/json" } : {}),
    ...(options.headers || {}),
  };

  if (sessionId && !("X-Session-Id" in headers) && !("x-session-id" in headers)) {
    headers["X-Session-Id"] = sessionId;
  }

  let res;
  try {
    res = await fetch(url, {
      credentials: "include",
      ...options,
      headers,
    });
  } catch {
    throw new Error("Network error. Please retry.");
  }

  const headerSession = res.headers.get("x-session-id");
  if (headerSession !== null) {
    persistSessionId(headerSession || null);
  }

  if (!res.ok) {
    let message = `Request failed: ${res.status}`;
    try {
      const ct = res.headers.get("content-type") || "";
      if (ct.includes("application/json")) {
        const data = await res.json();
        message = typeof data === "string" ? data : data?.error || JSON.stringify(data);
        if (data && typeof data === "object" && !Array.isArray(data) && "sessionId" in data) {
          const value = typeof data.sessionId === "string" ? data.sessionId : null;
          persistSessionId(value);
        }
      } else {
        message = await res.text();
      }
    } catch {
      // ignore parsing errors while forming message
    }
    throw new Error(message);
  }

  const ct = res.headers.get("content-type") || "";
  if (ct.includes("application/json")) {
    const json = await res.json();
    if (json && typeof json === "object" && !Array.isArray(json) && "sessionId" in json) {
      const value = typeof json.sessionId === "string" && json.sessionId ? json.sessionId : null;
      persistSessionId(value);
    }
    return json;
  }

  const txt = await res.text();
  if (!txt) {
    return {};
  }

  try {
    const parsed = JSON.parse(txt);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed) && "sessionId" in parsed) {
      const value = typeof parsed.sessionId === "string" && parsed.sessionId ? parsed.sessionId : null;
      persistSessionId(value);
    }
    return parsed;
  } catch {
    return {};
  }
}
