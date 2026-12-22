"use client";

/**
 * ConnectionBanner.tsx
 *
 * Shown above every page while the backend is unreachable (network failure or
 * timeout). The server may be waking from a cold start, so the copy sets that
 * expectation. It clears itself on the next successful response.
 */

import { useEffect, useState } from "react";
import { useConnection } from "@/contexts/ConnectionContext";

export function ConnectionBanner() {
  const { isBackendUnreachable } = useConnection();
  const [isOffline, setIsOffline] = useState(false);

  useEffect(() => {
    const update = () => setIsOffline(!navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  if (!isBackendUnreachable && !isOffline) return null;

  return (
    <div
      role="status"
      className="bg-warning/10 border-b border-warning/20 px-4 py-2 text-center text-sm text-warning"
    >
      {isOffline
        ? "You are offline. Check your network connection."
        : "Connecting to the server… it may be waking up from a cold start."}
    </div>
  );
}
