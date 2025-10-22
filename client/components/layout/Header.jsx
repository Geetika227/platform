import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { Link, useNavigate } from "react-router-dom";
export default function Header() {
    const { user, logout } = useAuth();
    const navigate = useNavigate();
    return (<header className="sticky top-0 z-40 backdrop-blur supports-[backdrop-filter]:bg-background/80 border-b">
      <div className="container mx-auto flex h-14 items-center justify-between px-4">
        <div className="flex items-center gap-3">
          <Link to="/" className="flex items-center gap-2 font-bold">
            <div className="h-6 w-6 rounded bg-gradient-to-br from-amber-400 to-rose-500"/>
            <span className="tracking-tight">CollabX Notebook</span>
          </Link>
        </div>
        <div className="flex items-center gap-3">
          {user ? (<>
              <button onClick={() => navigate("/dashboard")} className="rounded-md border px-3 py-1.5 text-sm hover:bg-accent">
                Dashboard
              </button>
              <button onClick={async () => {
                try {
                    const nb = await api("/api/notebooks", { method: "POST", body: JSON.stringify({}) });
                    navigate(`/?nb=${nb.id}`);
                }
                catch (error) {
                    console.error(error);
                    navigate("/");
                }
            }} className="rounded-md bg-primary text-primary-foreground px-3 py-1.5 text-sm hover:opacity-90">
                + New notebook
              </button>
              <span className="text-sm text-muted-foreground hidden sm:inline">
                {user.name}
              </span>
              <button onClick={async () => {
                await logout();
                navigate("/auth");
            }} className="rounded-md border px-3 py-1.5 text-sm hover:bg-accent">
                Log out
              </button>
            </>) : (<>
              <button onClick={() => navigate("/auth")} className="rounded-md border px-3 py-1.5 text-sm hover:bg-accent">
                Sign in
              </button>
              <button onClick={() => navigate("/auth?mode=signup")} className="rounded-md bg-primary text-primary-foreground px-3 py-1.5 text-sm hover:opacity-90">
                Create account
              </button>
            </>)}
        </div>
      </div>
    </header>);
}
