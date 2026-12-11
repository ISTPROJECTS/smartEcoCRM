"use client";

import React from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from "lucide-react";

export type ToastVariant = "success" | "warning" | "error" | "info";

interface ToastItem {
  id: number;
  message: string;
  variant: ToastVariant;
}

interface ToastContextValue {
  showToast: (message: string, variant?: ToastVariant, durationMs?: number) => void;
  dismissToast: (id: number) => void;
}

const ToastContext = React.createContext<ToastContextValue>({
  showToast: () => {},
  dismissToast: () => {},
});

const VARIANT_STYLES: Record<
  ToastVariant,
  { container: string; iconWrap: string; dismiss: string; icon: React.ComponentType<{ className?: string }> }
> = {
  success: {
    container: "bg-emerald-50 border-emerald-200 text-emerald-800",
    iconWrap: "bg-emerald-100 text-emerald-700",
    dismiss: "text-emerald-600 hover:text-emerald-900 hover:bg-emerald-100",
    icon: CheckCircle2,
  },
  warning: {
    container: "bg-amber-50 border-amber-200 text-amber-800",
    iconWrap: "bg-amber-100 text-amber-700",
    dismiss: "text-amber-600 hover:text-amber-900 hover:bg-amber-100",
    icon: AlertTriangle,
  },
  error: {
    container: "bg-red-50 border-red-200 text-red-800",
    iconWrap: "bg-red-100 text-red-700",
    dismiss: "text-red-600 hover:text-red-900 hover:bg-red-100",
    icon: AlertCircle,
  },
  info: {
    container: "bg-sky-50 border-sky-200 text-sky-800",
    iconWrap: "bg-sky-100 text-sky-700",
    dismiss: "text-sky-600 hover:text-sky-900 hover:bg-sky-100",
    icon: Info,
  },
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = React.useState<ToastItem[]>([]);
  const timersRef = React.useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());
  const nextIdRef = React.useRef(1);

  const dismissToast = React.useCallback((id: number) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = React.useCallback(
    (message: string, variant: ToastVariant = "success", durationMs?: number) => {
      if (!message) return;
      const id = nextIdRef.current++;
      const timeout = durationMs ?? (variant === "warning" || variant === "error" ? 6000 : 4000);

      setToasts((prev) => [...prev.slice(-3), { id, message, variant }]);

      const timer = setTimeout(() => {
        timersRef.current.delete(id);
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, timeout);
      timersRef.current.set(id, timer);
    },
    []
  );

  React.useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const value = React.useMemo(
    () => ({ showToast, dismissToast }),
    [showToast, dismissToast]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}

      {/* Floating Top-Right Toast Viewport */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed top-16 right-4 sm:right-6 z-[70] flex flex-col gap-2.5 w-[calc(100vw-2rem)] sm:w-96 pointer-events-none print:hidden"
        >
          {toasts.map((toast) => {
            const style = VARIANT_STYLES[toast.variant];
            const Icon = style.icon;
            return (
              <div
                key={toast.id}
                role="status"
                className={`pointer-events-auto flex items-start gap-3 rounded-xl border ${style.container} px-3.5 py-3 shadow-lg shadow-slate-900/10 animate-in fade-in slide-in-from-top-2 duration-200`}
              >
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${style.iconWrap}`}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <p className="flex-1 text-xs font-medium leading-relaxed pt-0.5 break-words">
                  {toast.message}
                </p>
                <button
                  type="button"
                  onClick={() => dismissToast(toast.id)}
                  aria-label="Dismiss notification"
                  className={`shrink-0 rounded-md p-1 -mr-1 -mt-0.5 transition-colors cursor-pointer ${style.dismiss}`}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </ToastContext.Provider>
  );
}

export function useToast() {
  return React.useContext(ToastContext);
}
