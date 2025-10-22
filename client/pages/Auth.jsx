import Header from "@/components/layout/Header";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
export default function AuthPage() {
    const navigate = useNavigate();
    const [params] = useSearchParams();
    const initialMode = params.get("mode") === "signup" ? "signup" : "login";
    const [mode, setMode] = useState(initialMode);
    const { refresh, setUser } = useAuth();
    const [error, setError] = useState("");
    useEffect(() => {
        setMode(initialMode);
    }, [initialMode]);
    async function onSubmit(e) {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        const email = String(form.get("email") || "").trim();
        const password = String(form.get("password") || "").trim();
        const name = String(form.get("name") || "").trim();
        setError("");
        try {
            let me;
            if (mode === "signup") {
                me = await api("/api/auth/signup", {
                    method: "POST",
                    body: JSON.stringify({ email, password, name }),
                });
            }
            else {
                me = await api("/api/auth/login", {
                    method: "POST",
                    body: JSON.stringify({ email, password }),
                });
            }
            if (me) {
                setUser(me);
            }
            await refresh();
            navigate("/");
        }
        catch (err) {
            const msg = String(err?.message || err || "");
            if (/already registered/i.test(msg) || /409/.test(msg)) {
                setMode("login");
                setError("Email already registered. Please sign in.");
                return;
            }
            if (/invalid credentials/i.test(msg) || /401/.test(msg)) {
                setError("Invalid email or password.");
                return;
            }
            setError(msg);
        }
    }
    return (<div className="min-h-screen bg-gradient-to-br from-amber-50 to-orange-50">
      <Header />
      <main className="container mx-auto px-4">
        <div className="mx-auto max-w-md mt-16 rounded-xl border bg-card p-6 shadow-sm">
          <div className="mb-6 text-center">
            <h1 className="text-2xl font-bold tracking-tight">
              {mode === "signup" ? "Create your account" : "Welcome back"}
            </h1>
            <p className="text-sm text-muted-foreground">
              {mode === "signup" ? "Start your first notebook in seconds" : "Sign in to continue"}
            </p>
          </div>
          <form onSubmit={onSubmit} className="space-y-4">
            {error && (<div className="rounded-md bg-red-50 text-red-700 px-3 py-2 text-sm border border-red-200">
                {error}
              </div>)}
            {mode === "signup" && (<div className="space-y-2">
                <label className="text-sm font-medium">Name</label>
                <input name="name" required placeholder="Ada Lovelace" className="w-full rounded-md border px-3 py-2 focus:outline-none focus:ring-2 focus:ring-amber-400"/>
              </div>)}
            <div className="space-y-2">
              <label className="text-sm font-medium">Email</label>
              <input type="email" name="email" required placeholder="you@example.com" className="w-full rounded-md border px-3 py-2 focus:outline-none focus:ring-2 focus:ring-amber-400"/>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Password</label>
              <input type="password" name="password" required placeholder="••••••••" className="w-full rounded-md border px-3 py-2 focus:outline-none focus:ring-2 focus:ring-amber-400"/>
            </div>
            <button className="w-full rounded-md bg-primary text-primary-foreground py-2 font-medium hover:opacity-90">
              {mode === "signup" ? "Create account" : "Sign in"}
            </button>
          </form>
          <div className="mt-4 text-center text-sm">
            {mode === "signup" ? (<span>
                Already have an account?{" "}
                <button className="text-amber-600 hover:underline" onClick={() => setMode("login")}>
                  Sign in
                </button>
              </span>) : (<span>
                New here?{" "}
                <button className="text-amber-600 hover:underline" onClick={() => setMode("signup")}>
                  Create an account
                </button>
              </span>)}
          </div>
        </div>
      </main>
    </div>);
}
