"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
export default function Logout() {
  const router = useRouter();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <div>
      <button
        className="btn"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            const r = await fetch("/api/auth/logout", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: "{}",
            });
            if (!r.ok) throw new Error();
            router.replace("/login");
            router.refresh();
          } catch {
            setError("退出失败，请重试。");
            setBusy(false);
          }
        }}
      >
        {busy ? "正在退出…" : "退出登录"}
      </button>
      {error && (
        <p role="alert" className="alert-text">
          {error}
        </p>
      )}
    </div>
  );
}
