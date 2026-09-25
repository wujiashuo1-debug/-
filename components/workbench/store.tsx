"use client";
import { createContext, useContext, useEffect, useState, useRef } from "react";
import { usePathname } from "next/navigation";
import type { AppData, Candidate, RecruitmentBatch } from "@/types/domain";
interface Store {
  data: AppData;
  batch: string;
  setBatch: (s: string) => void;
  update: (
    id: string,
    patch: Partial<Candidate>,
    action: string,
  ) => Promise<boolean>;
  add: (c: Candidate) => Promise<string | null>;
  addBatch: (b: RecruitmentBatch) => Promise<boolean>;
  refresh: () => Promise<void>;
  error: string;
  busy: boolean;
}
const Context = createContext<Store | null>(null);
const empty: AppData = {
  version: 1,
  candidates: [],
  batches: [],
  activities: [],
};
export function StoreProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [data, setData] = useState<AppData>(empty),
    [batch, setBatch] = useState(""),
    [ready, setReady] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const locked = useRef(false);
  async function refresh() {
    try {
      const r = await fetch("/api/admin/workspace?compact=1", { cache: "no-cache" });
      const result = await r.json();
      if (!r.ok) throw new Error(result.error);
      setData(result.data);
      setBatch(previous => result.data.batches.some((b: RecruitmentBatch) => b.name === previous) ? previous : result.data.batches[0]?.name || "");
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "服务器连接失败，请重试。");
    } finally {
      setReady(true);
    }
  }
  useEffect(() => {
    let active = true;
    const load = () =>
      fetch("/api/admin/workspace?compact=1", { cache: "no-cache" })
        .then(async (r) => {
          const value = await r.json();
          if (!r.ok) throw new Error(value.error);
          return value;
        })
        .then((value) => {
          if (active) {
            setData(value.data);
            setBatch(previous => value.data.batches.some((b: RecruitmentBatch) => b.name === previous) ? previous : value.data.batches[0]?.name || "");
            setError("");
          }
        })
        .catch((e) => {
          if (active)
            setError(e instanceof Error ? e.message : "无法读取服务器记录。");
        })
        .finally(() => {
          if (active) setReady(true);
        });
    void load();

    return () => {
      active = false;
    };
  }, [pathname]);
  async function mutate(body: Record<string, unknown>) {
    if (locked.current) {
      setError("上一个操作尚未完成，请稍后重试。");
      return null;
    }
    locked.current = true;
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/admin/workspace?compact=1", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await r.json();
      if (!r.ok) throw new Error(result.error || "保存失败，请重试。");
      setData(result.data);
      setBatch(previous => result.data.batches.some((b: RecruitmentBatch) => b.name === previous) ? previous : result.data.batches[0]?.name || "");
      return result;
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "服务器连接失败，修改没有保存。",
      );
      return null;
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  async function update(id: string, patch: Partial<Candidate>, label: string) {
    return !!(await mutate({
      action: "update",
      id,
      revision: data.candidates.find((c) => c.id === id)?.revision,
      patch,
      label,
    }));
  }
  async function add(c: Candidate) {
    const result = await mutate({ action: "add", candidate: c });
    return result?.id || null;
  }
  async function addBatch(b: RecruitmentBatch) {
    return !!(await mutate({ action: "batch", batch: b }));
  }
  return (
    <Context.Provider
      value={{
        data,
        batch,
        setBatch,
        update,
        add,
        addBatch,
        refresh,
        error,
        busy,
      }}
    >
      {ready ? (
        children
      ) : (
        <div className="loading" role="status">
          正在连接招新工作台…
        </div>
      )}
    </Context.Provider>
  );
}
export function useStore() {
  const store = useContext(Context);
  if (!store) throw new Error("StoreProvider missing");
  return store;
}
