import Header from "@/components/layout/Header";
import { useAuth } from "@/hooks/useAuth";
import { api } from "@/lib/api";
import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
const defaultSnippets = {
    python: "print('Hello from Python!')",
    cpp: "#include <bits/stdc++.h>\nusing namespace std;\nint main(){ cout << \"Hello from C++!\\n\"; return 0;}\n",
    javascript: "console.log('Hello from JavaScript!')",
};
export default function Index() {
    const { user, loading } = useAuth();
    const navigate = useNavigate();
    const [params, setParams] = useSearchParams();
    const [nb, setNb] = useState(null);
    const [cells, setCells] = useState([]);
    const [title, setTitle] = useState("Untitled Notebook");
    const saveTimer = useRef(null);
    // Load server notebook for signed-in users
    useEffect(() => {
        async function boot() {
            if (loading || !user)
                return;
            const nbParam = params.get("nb");
            async function tryLoad() {
                if (nbParam) {
                    const found = await api(`/api/notebooks/${nbParam}`);
                    setNb(found);
                    setTitle(found.title || "Untitled Notebook");
                    setCells(Array.isArray(found.cells) ? found.cells : [{ id: crypto.randomUUID(), language: "python", code: defaultSnippets.python }]);
                    return true;
                }
                const list = await api("/api/notebooks");
                if (list.length > 0) {
                    const latest = list[0];
                    setNb(latest);
                    setTitle(latest.title || "Untitled Notebook");
                    setCells(Array.isArray(latest.cells) ? latest.cells : [{ id: crypto.randomUUID(), language: "python", code: defaultSnippets.python }]);
                    setParams((p) => {
                        const np = new URLSearchParams(p);
                        np.set("nb", latest.id);
                        return np;
                    }, { replace: true });
                    return true;
                }
                const created = await api("/api/notebooks", { method: "POST", body: JSON.stringify({}) });
                setNb(created);
                setTitle(created.title || "Untitled Notebook");
                setCells(Array.isArray(created.cells) ? created.cells : [{ id: crypto.randomUUID(), language: "python", code: defaultSnippets.python }]);
                setParams((p) => {
                    const np = new URLSearchParams(p);
                    np.set("nb", created.id);
                    return np;
                }, { replace: true });
                return true;
            }
            try {
                await tryLoad();
            }
            catch (e) {
                const msg = String(e?.message || e || "");
                if (/not authenticated/i.test(msg) || /401/.test(msg)) {
                    try {
                        // attempt to refresh session and retry once
                        const me = await api("/api/auth/me");
                        if (me?.id) {
                            await tryLoad();
                            return;
                        }
                    }
                    catch { }
                    // fallback: navigate to auth
                    navigate("/auth");
                }
                else {
                    console.error(e);
                }
            }
        }
        boot();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [loading, user]);
    // LocalStorage fallback for guests
    useEffect(() => {
        if (user)
            return; // guests only
        const raw = localStorage.getItem("notebook:default");
        if (raw) {
            try {
                setCells(JSON.parse(raw));
                return;
            }
            catch { }
        }
        setCells([{ id: crypto.randomUUID(), language: "python", code: defaultSnippets.python }]);
    }, [user]);
    // Persist for guests and autosave for users
    useEffect(() => {
        if (!cells)
            return;
        if (!user) {
            localStorage.setItem("notebook:default", JSON.stringify(cells));
            return;
        }
        if (!nb)
            return;
        window.clearTimeout(saveTimer.current || undefined);
        saveTimer.current = window.setTimeout(async () => {
            try {
                const updated = await api(`/api/notebooks/${nb.id}`, {
                    method: "PUT",
                    body: JSON.stringify({ title, cells }),
                });
                setNb(updated);
            }
            catch (e) {
                console.error(e);
            }
        }, 600);
    }, [cells, title, user, nb]);
    const addCell = (lang) => setCells((c) => [...c, { id: crypto.randomUUID(), language: lang, code: defaultSnippets[lang] }]);
    const updateCell = (id, patch) => setCells((list) => list.map((c) => (c.id === id ? { ...c, ...patch } : c)));
    const removeCell = (id) => setCells((l) => l.filter((c) => c.id !== id));
    async function runCell(cell) {
        updateCell(cell.id, { running: true, stdout: "", stderr: "" });
        try {
            const res = await api("/api/run", {
                method: "POST",
                body: JSON.stringify({ language: cell.language, code: cell.code }),
            });
            updateCell(cell.id, { running: false, stdout: res.stdout, stderr: res.stderr });
        }
        catch (e) {
            updateCell(cell.id, { running: false, stderr: e?.message || String(e) });
        }
    }
    async function runAll() {
        for (const cell of cells) {
            // eslint-disable-next-line no-await-in-loop
            await runCell(cell);
        }
    }
    if (!loading && !user) {
        return (<div className="min-h-screen bg-background">
        <Header />
        <main className="container mx-auto px-4">
          {/* Hero */}
          <section className="mt-16 grid gap-10 lg:grid-cols-2 items-center">
            <div>
              <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight">
                Welcome to <span className="text-amber-500">Colaboratory</span>
              </h1>
              <p className="mt-4 text-lg text-muted-foreground max-w-xl">
                Colaboratory, or "Colab" for short, lets you write and execute code through your browser. Perfect for data analysis, machine learning and education.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <button onClick={() => navigate("/auth?mode=signup")} className="rounded-md bg-blue-600 text-white px-5 py-2 font-medium hover:opacity-90">
                  Start coding now
                </button>
                <button onClick={() => navigate("/auth")} className="rounded-md border px-5 py-2 font-medium hover:bg-accent">
                  Sign in to continue
                </button>
              </div>
            </div>
            <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
              <div className="border-b px-4 py-2 bg-muted flex items-center justify-between">
                <span className="font-medium">Notebook preview</span>
                <span className="text-xs text-muted-foreground">Python • C++ • JavaScript</span>
              </div>
              <div className="p-4">
                <pre className="rounded bg-muted p-3 text-xs overflow-auto">{defaultSnippets.python}</pre>
              </div>
            </div>
          </section>

          {/* Features Row */}
          <section className="mt-20 grid gap-10 sm:grid-cols-3">
            <div className="text-center space-y-2">
              <div className="mx-auto h-10 w-10 rounded-full bg-amber-100 text-2xl flex items-center justify-center">⟲</div>
              <h3 className="font-semibold">No setup required</h3>
              <p className="text-sm text-muted-foreground">Open your browser and start coding. No installs.</p>
            </div>
            <div className="text-center space-y-2">
              <div className="mx-auto h-10 w-10 rounded-full bg-amber-100 text-2xl flex items-center justify-center">👥</div>
              <h3 className="font-semibold">Easy sharing</h3>
              <p className="text-sm text-muted-foreground">Share notebooks with a link for effortless collaboration.</p>
            </div>
            <div className="text-center space-y-2">
              <div className="mx-auto h-10 w-10 rounded-full bg-amber-100 text-2xl flex items-center justify-center">⚡</div>
              <h3 className="font-semibold">Powerful computing</h3>
              <p className="text-sm text-muted-foreground">Run Python, C++ and JS with safe, sandboxed execution.</p>
            </div>
          </section>

          {/* Cards */}
          <section className="mt-16">
            <div className="mx-auto max-w-3xl rounded-xl border bg-card p-6 shadow-sm space-y-4">
              <h2 className="text-xl font-semibold">Perfect for data science and machine learning</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {[
                { title: "Data Analysis", desc: "Import, clean and analyze datasets with popular libraries." },
                { title: "Machine Learning", desc: "Build and train models. Great for tutorials and demos." },
                { title: "Education", desc: "Create interactive tutorials and assignments in the browser." },
                { title: "Research", desc: "Reproducible research with embedded code and visualizations." },
            ].map((c) => (<div key={c.title} className="rounded-lg border p-4">
                    <div className="font-medium">{c.title}</div>
                    <div className="text-sm text-muted-foreground">{c.desc}</div>
                  </div>))}
              </div>
            </div>
          </section>

          {/* Bottom CTA */}
          <section className="my-16 text-center">
            <h3 className="mb-4 text-xl font-semibold">Ready to get started?</h3>
            <button onClick={() => navigate("/auth?mode=signup")} className="rounded-md bg-blue-600 text-white px-5 py-2 font-medium hover:opacity-90">
              Create your first notebook
            </button>
          </section>
        </main>
      </div>);
    }
    return (<div className="min-h-screen bg-background">
      <Header />
      <main className="container mx-auto px-4">
        <div className="flex items-center justify-between py-4">
          <div className="flex items-center gap-3">
            <input value={title} onChange={(e) => setTitle(e.target.value)} className="text-xl font-bold bg-transparent outline-none"/>
            <span className="text-xs rounded bg-amber-100 text-amber-900 px-2 py-0.5">Auto-saved</span>
          </div>
          <div className="flex gap-2">
            <button onClick={() => addCell("python")} className="rounded-md border px-3 py-1.5 text-sm hover:bg-accent">+ Python</button>
            <button onClick={() => addCell("cpp")} className="rounded-md border px-3 py-1.5 text-sm hover:bg-accent">+ C++</button>
            <button onClick={() => addCell("javascript")} className="rounded-md border px-3 py-1.5 text-sm hover:bg-accent">+ JavaScript</button>
            <button onClick={runAll} className="rounded-md bg-primary text-primary-foreground px-3 py-1.5 text-sm hover:opacity-90">Run all</button>
          </div>
        </div>

        <div className="space-y-6 pb-24">
          {cells.map((cell) => (<div key={cell.id} className="rounded-lg border bg-card shadow-sm">
              <div className="flex items-center justify-between border-b bg-muted px-3 py-2">
                <div className="flex items-center gap-2">
                  <select value={cell.language} onChange={(e) => updateCell(cell.id, { language: e.target.value })} className="rounded-md border bg-background px-2 py-1 text-sm">
                    <option value="python">Python</option>
                    <option value="cpp">C++</option>
                    <option value="javascript">JavaScript</option>
                  </select>
                  <button onClick={() => runCell(cell)} className="rounded-md bg-primary text-primary-foreground px-3 py-1.5 text-sm hover:opacity-90">
                    {cell.running ? "Running..." : "Run"}
                  </button>
                </div>
                <button onClick={() => removeCell(cell.id)} className="text-sm text-muted-foreground hover:underline">Delete</button>
              </div>
              <div className="grid gap-0 md:grid-cols-2">
                <textarea value={cell.code} onChange={(e) => updateCell(cell.id, { code: e.target.value })} spellCheck={false} className="min-h-[180px] w-full resize-y bg-zinc-950 text-zinc-100 p-3 font-mono text-sm outline-none"/>
                <div className="border-l p-3">
                  <div className="text-xs font-medium text-muted-foreground">Output</div>
                  <pre className="mt-2 whitespace-pre-wrap text-sm text-emerald-700">{cell.stdout}</pre>
                  {cell.stderr && (<pre className="mt-2 whitespace-pre-wrap text-sm text-red-600">{cell.stderr}</pre>)}
                </div>
              </div>
            </div>))}
        </div>
      </main>
    </div>);
}
