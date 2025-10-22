import {
  readUsers,
  writeUsers,
  readSessions,
  writeSessions,
  hashPassword,
  verifyPassword,
  newId,
  defaultProfile,
  normalizeProfile,
} from "../utils/store.js";

const SESSION_COOKIE = "sid";

function normalizeHeaderValue(value) {
  if (!value) return null;
  if (Array.isArray(value)) return value[0] ?? null;
  if (typeof value === "string" && value.trim()) return value.trim();
  return null;
}

function getSessionId(req) {
  const cookieSid = req.cookies?.[SESSION_COOKIE];
  if (cookieSid && typeof cookieSid === "string") return cookieSid;
  const headerSid = normalizeHeaderValue(req.headers?.["x-session-id"]);
  return headerSid;
}

function isSecureRequest(req) {
  try {
    if (req.secure) return true;
    const proto = String(req.headers?.["x-forwarded-proto"] || req.protocol || "").split(",")[0];
    if (proto === "https") return true;
  } catch {
    // ignore issues determining protocol
  }
  return process.env.NODE_ENV === "production";
}

function setSessionCookie(req, res, sid) {
  const secure = isSecureRequest(req);
  const sameSite = secure ? "none" : "lax";
  res.cookie(SESSION_COOKIE, sid, {
    httpOnly: true,
    sameSite,
    secure,
    path: "/",
    maxAge: 1000 * 60 * 60 * 24 * 7,
  });
  res.setHeader("x-session-id", sid);
}

function clearSessionCookie(req, res) {
  const secure = isSecureRequest(req);
  const sameSite = secure ? "none" : "lax";
  res.clearCookie(SESSION_COOKIE, { path: "/", sameSite, secure });
  res.setHeader("x-session-id", "");
}

async function createSessionRecord(userId) {
  const sessions = await readSessions();
  const sid = newId("sid");
  const now = Date.now();
  sessions.push({ sid, userId, createdAt: now, lastSeenAt: now });
  await writeSessions(sessions);
  return sid;
}

function serializeUser(user, sessionId) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    profile: user.profile,
    sessionId,
  };
}

export const signup = async (req, res) => {
  const { email, password, name } = req.body ?? {};
  if (!email || !password || !name) {
    return res.status(400).json({ error: "Missing name, email or password" });
  }

  const users = await readUsers();
  const normalizedEmail = String(email).toLowerCase();
  const existing = users.find((user) => user.email.toLowerCase() === normalizedEmail);
  if (existing) {
    return res.status(409).json({ error: "Email already registered" });
  }

  const user = {
    id: newId("usr"),
    email: normalizedEmail,
    name: String(name),
    passwordHash: hashPassword(password),
    createdAt: Date.now(),
    profile: defaultProfile(),
  };

  users.push(user);
  await writeUsers(users);

  const sid = await createSessionRecord(user.id);
  setSessionCookie(req, res, sid);

  return res.status(201).json(serializeUser(user, sid));
};

export const login = async (req, res) => {
  const { email, password } = req.body ?? {};
  if (!email || !password) {
    return res.status(400).json({ error: "Missing email or password" });
  }

  const users = await readUsers();
  const normalizedEmail = String(email).toLowerCase();
  const user = users.find((item) => item.email.toLowerCase() === normalizedEmail);
  if (!user || !verifyPassword(password, user.passwordHash)) {
    return res.status(401).json({ error: "Invalid credentials" });
  }

  const sid = await createSessionRecord(user.id);
  setSessionCookie(req, res, sid);

  return res.json(serializeUser(user, sid));
};

export const me = async (req, res) => {
  const sid = getSessionId(req);
  if (!sid) {
    clearSessionCookie(req, res);
    return res.status(401).json({ error: "Not authenticated" });
  }

  const sessions = await readSessions();
  const session = sessions.find((item) => item.sid === sid);
  if (!session) {
    clearSessionCookie(req, res);
    return res.status(401).json({ error: "Invalid session" });
  }

  const users = await readUsers();
  const user = users.find((item) => item.id === session.userId);
  if (!user) {
    const remaining = sessions.filter((item) => item.sid !== sid);
    await writeSessions(remaining);
    clearSessionCookie(req, res);
    return res.status(401).json({ error: "Invalid session" });
  }

  if (normalizeProfile(user)) {
    await writeUsers(users);
  }
  session.lastSeenAt = Date.now();
  await writeSessions(sessions);
  res.setHeader("x-session-id", sid);

  return res.json(serializeUser(user, sid));
};

export const logout = async (req, res) => {
  const sid = getSessionId(req);
  if (sid) {
    const sessions = await readSessions();
    const nextSessions = sessions.filter((item) => item.sid !== sid);
    await writeSessions(nextSessions);
  }

  clearSessionCookie(req, res);
  return res.json({ ok: true, sessionId: null });
};
