import React, { createContext, useCallback, useContext, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

const ToastContext = createContext({ notify: () => {} });

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback((message, type = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  return (
    <ToastContext.Provider value={{ notify }}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="true"
        className="fixed bottom-4 right-4 z-[80] flex flex-col gap-2 w-[min(22rem,calc(100vw-2rem))]"
      >
        {toasts.map((toast) => {
          const Icon =
            toast.type === 'success' ? CheckCircle2 : toast.type === 'error' ? AlertTriangle : Info;
          const colorCls =
            toast.type === 'success'
              ? 'border-risk-low bg-surface text-ink'
              : toast.type === 'error'
              ? 'border-risk-high bg-surface text-ink'
              : 'border-accent bg-surface text-ink';
          const iconCls =
            toast.type === 'success'
              ? 'text-risk-low'
              : toast.type === 'error'
              ? 'text-risk-high'
              : 'text-accent';

          return (
            <div
              key={toast.id}
              role="status"
              className={`flex items-start gap-2.5 px-3.5 py-3 rounded-lg border shadow-raised text-sm ${colorCls}`}
            >
              <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${iconCls}`} strokeWidth={1.9} />
              <span className="flex-1 leading-snug">{toast.message}</span>
              <button
                type="button"
                onClick={() => dismiss(toast.id)}
                aria-label="Dismiss notification"
                className="text-ink-muted hover:text-ink transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
