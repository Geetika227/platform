import { useEffect, useState, useCallback } from "react";
import { api, setSessionId } from "@/lib/api";
export function useAuth() {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);
    const refresh = useCallback(async () => {
        try {
            setLoading(true);
            const me = await api("/api/auth/me");
            setUser(me);
        }
        catch (error) {
            setUser(null);
            const message = String(error?.message || error || "");
            if (/not authenticated/i.test(message) || /invalid session/i.test(message)) {
                setSessionId(null);
            }
        }
        finally {
            setLoading(false);
        }
    }, []);
    useEffect(() => {
        refresh();
    }, [refresh]);
    const logout = useCallback(async () => {
        try {
            await api("/api/auth/logout", { method: "POST" });
        }
        finally {
            setSessionId(null);
            setUser(null);
        }
    }, []);
    return { user, loading, refresh, logout, setUser };
}
