"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Delete } from "lucide-react";
import { usePosStore } from "@/lib/pos-store";
import { useSession } from "@/lib/session-context";
import { tenantStorageKeys } from "@/lib/tenant-keys";

type StaffSession = {
  employeeId: string;
  name: string;
  positionTitle: string | null;
};

export function PinLockScreen() {
  const { state, actions } = usePosStore();
  const session = useSession();
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [shake, setShake] = useState(false);
  const [checking, setChecking] = useState(false);
  const errorTimer = useRef<number | null>(null);

  const tenantId = session.tenantId ?? "personal_demo";
  const register = state.registers[0];
  const storeName = session.tenantName || state.settings.companyName || "TanAwa";
  const storeCode = register?.login || state.settings.subdomain || tenantId.slice(-6);

  const rememberOperator = (operator: StaffSession) => {
    try {
      window.sessionStorage.setItem(tenantStorageKeys(tenantId).staffSession, JSON.stringify(operator));
    } catch {
      // Private mode: the in-memory unlock still works.
    }
  };

  const fail = (message: string) => {
    setError(message);
    setPin("");
    setShake(true);
    if (errorTimer.current) window.clearTimeout(errorTimer.current);
    errorTimer.current = window.setTimeout(() => setShake(false), 420);
  };

  const unlockLocally = (value: string): boolean => {
    const employee = state.employees.find((entry) => entry.pin === value && entry.status !== "suspended");
    if (!employee) return false;
    const position = state.positions.find((entry) => entry.title === employee.position);
    if (position && !position.posAccess) return false;
    if (!actions.unlockPosWithEmployee(employee.id)) return false;
    rememberOperator({ employeeId: employee.id, name: employee.name, positionTitle: employee.position ?? null });
    return true;
  };

  const submit = async (value: string) => {
    if (value.length !== 4 || checking) return;
    setChecking(true);
    setError("");
    try {
      const response = await fetch("/api/v1/pos/unlock", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pin: value }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        mode?: string;
        error?: string;
        employee?: { id: string; name: string; positionTitle?: string | null };
      };
      if (payload.mode === "postgres") {
        if (response.ok && payload.ok && payload.employee) {
          if (actions.unlockPosWithEmployee(payload.employee.id)) {
            rememberOperator({
              employeeId: payload.employee.id,
              name: payload.employee.name,
              positionTitle: payload.employee.positionTitle ?? null,
            });
            return;
          }
        }
        fail(payload.error || "Invalid PIN or no POS access");
        return;
      }
    } catch {
      // Offline or local mode: verify against the hydrated register state.
    } finally {
      setChecking(false);
    }

    if (unlockLocally(value)) {
      setPin("");
      setError("");
      return;
    }
    fail("Invalid PIN or no POS access");
  };

  const press = (digit: string) => {
    if (checking) return;
    setError("");
    const next = `${pin}${digit}`.slice(-4);
    setPin(next);
    if (next.length === 4) void submit(next);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (/^[0-9]$/.test(event.key)) press(event.key);
      else if (event.key === "Backspace") setPin((current) => current.slice(0, -1));
      else if (event.key === "Escape") {
        setPin("");
        setError("");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pin, checking]);

  useEffect(() => () => {
    if (errorTimer.current) window.clearTimeout(errorTimer.current);
  }, []);

  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

  return (
    <div className="flex min-h-screen flex-col bg-[#17191C] text-white">
      <div className="flex items-center justify-between px-5 py-4">
        <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-slate-500">TanAwa POS</span>
        <Link
          href="/manage/welcome"
          className="flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-semibold text-slate-400 transition hover:bg-white/10 hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Console
        </Link>
      </div>

      <div className="flex flex-1 flex-col items-center justify-center px-4 pb-10">
        <img src="/logo.jpg" alt="TanAwa" className="h-16 w-16 rounded-2xl object-contain shadow-lg" />
        <h1 className="mt-4 text-2xl font-bold tracking-tight">TanAwa POS</h1>
        <p className="mt-1 text-xs text-slate-400">Enter your 4-digit PIN to unlock register</p>

        <div className={`mt-7 flex gap-3.5 ${shake ? "animate-[pin-shake_0.4s_ease-in-out]" : ""}`}>
          {[0, 1, 2, 3].map((index) => (
            <span
              key={index}
              className={`h-3.5 w-3.5 rounded-full border-2 transition-all ${
                index < pin.length
                  ? "scale-110 border-sky-400 bg-sky-400"
                  : "border-slate-600 bg-transparent"
              } ${error ? "border-rose-400" : ""}`}
            />
          ))}
        </div>
        <p role="alert" aria-live="polite" className="mt-2 min-h-4 text-[11px] font-semibold text-rose-400">
          {error || (checking ? "Checking PIN…" : "")}
        </p>

        <div className="mt-5 grid grid-cols-3 gap-3">
          {keys.map((digit) => (
            <button
              key={digit}
              type="button"
              onClick={() => press(digit)}
              className="h-14 w-14 cursor-pointer rounded-full bg-[#24272C] font-mono text-lg font-bold text-white transition hover:bg-[#33373E] active:scale-95"
            >
              {digit}
            </button>
          ))}
          <button
            type="button"
            onClick={() => { setPin(""); setError(""); }}
            className="h-14 w-14 cursor-pointer rounded-full bg-[#24272C] text-[10px] font-bold uppercase tracking-wide text-slate-300 transition hover:bg-[#33373E] active:scale-95"
          >
            Clear
          </button>
          <button
            type="button"
            onClick={() => press("0")}
            className="h-14 w-14 cursor-pointer rounded-full bg-[#24272C] font-mono text-lg font-bold text-white transition hover:bg-[#33373E] active:scale-95"
          >
            0
          </button>
          <button
            type="button"
            onClick={() => setPin((current) => current.slice(0, -1))}
            aria-label="Backspace"
            className="flex h-14 w-14 cursor-pointer items-center justify-center rounded-full bg-[#24272C] text-white transition hover:bg-[#33373E] active:scale-95"
          >
            <Delete className="h-5 w-5" />
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-2 border-t border-white/5 px-6 py-4 text-[11px] text-slate-400">
        <div>
          <p className="font-semibold text-slate-200">{storeName}</p>
          <p>{register?.title ? `Register in “${storeName}”` : "Register"}</p>
          <p className="font-mono text-[10px] text-slate-500">Store ID: {storeCode}</p>
        </div>
        <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-slate-600">
          {state.isOnline ? "Online" : "Offline"}
        </span>
      </div>
    </div>
  );
}
