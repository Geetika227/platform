import {
  readSessions,
  readUsers,
  writeUsers,
  writeSessions,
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

async function requireUser(req, res) {
  const sid = getSessionId(req);
  if (!sid) {
    if (res) {
      res.setHeader("x-session-id", "");
    }
    return { error: { status: 401, message: "Not authenticated" } };
  }

  const sessions = await readSessions();
  const session = sessions.find((item) => item.sid === sid);
  if (!session) {
    if (res) {
      res.setHeader("x-session-id", "");
    }
    return { error: { status: 401, message: "Invalid session" } };
  }

  const users = await readUsers();
  const user = users.find((item) => item.id === session.userId);
  if (!user) {
    if (res) {
      res.setHeader("x-session-id", "");
    }
    return { error: { status: 401, message: "Invalid session" } };
  }

  if (!user.profile) {
    user.profile = defaultProfile();
    await writeUsers(users);
  } else if (normalizeProfile(user)) {
    await writeUsers(users);
  }

  session.lastSeenAt = Date.now();
  await writeSessions(sessions);

  return { user, users, sid };
}

export const listNotebooks = async (req, res) => {
  const result = await requireUser(req, res);
  if (result.error) {
    return res.status(result.error.status).json({ error: result.error.message });
  }

  res.setHeader("x-session-id", result.sid);
  const notebooks = result.user.profile?.notebooks ?? [];
  return res.json(notebooks);
};

export const createNotebook = async (req, res) => {
  const result = await requireUser(req, res);
  if (result.error) {
    return res.status(result.error.status).json({ error: result.error.message });
  }

  const users = result.users;
  const user = result.user;
  const now = Date.now();
  const cells = Array.isArray(req.body?.cells)
    ? req.body.cells
    : [{ id: newId("cell"), language: "python", code: "print('Hello from Python!')" }];

  const notebook = {
    id: newId("nbk"),
    title: String(req.body?.title ?? "Untitled Notebook"),
    createdAt: now,
    updatedAt: now,
    cells,
  };

  if (!user.profile) {
    user.profile = defaultProfile();
  }
  user.profile.notebooks.unshift(notebook);
  await writeUsers(users);
  res.setHeader("x-session-id", result.sid);

  return res.status(201).json(notebook);
};

export const getNotebook = async (req, res) => {
  const result = await requireUser(req, res);
  if (result.error) {
    return res.status(result.error.status).json({ error: result.error.message });
  }

  const id = String(req.params.id);
  const notebooks = result.user.profile?.notebooks ?? [];
  const notebook = notebooks.find((item) => item.id === id);
  if (!notebook) {
    return res.status(404).json({ error: "Notebook not found" });
  }

  res.setHeader("x-session-id", result.sid);
  return res.json(notebook);
};

export const updateNotebook = async (req, res) => {
  const result = await requireUser(req, res);
  if (result.error) {
    return res.status(result.error.status).json({ error: result.error.message });
  }

  const users = result.users;
  const user = result.user;
  const id = String(req.params.id);
  const notebooks = user.profile?.notebooks ?? [];
  const notebook = notebooks.find((item) => item.id === id);
  if (!notebook) {
    return res.status(404).json({ error: "Notebook not found" });
  }

  if (typeof req.body?.title === "string") {
    notebook.title = req.body.title;
  }
  if (Array.isArray(req.body?.cells)) {
    notebook.cells = req.body.cells;
  }
  notebook.updatedAt = Date.now();
  await writeUsers(users);
  res.setHeader("x-session-id", result.sid);

  return res.json(notebook);
};
