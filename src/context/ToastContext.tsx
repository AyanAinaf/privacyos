import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

export type ToastTone = 'success' | 'warning' | 'error' | 'info';

interface ToastItem {
  id: string;
  tone: ToastTone;
  title: string;
  description?: string;
}

interface ToastContextValue {
  notify: (toast: Omit<ToastItem, 'id'>) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const notify = useCallback(
    (toast: Omit<ToastItem, 'id'>) => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setItems((prev) => [...prev.slice(-3), { ...toast, id }]);
      window.setTimeout(() => {
        dismiss(id);
      }, 4500);
    },
    [dismiss]
  );

  const iconFor = (tone: ToastTone) => {
    if (tone === 'success') return <CheckCircle2 className="h-4 w-4 text-[#17645F] shrink-0 mt-0.5" />;
    if (tone === 'warning') return <AlertTriangle className="h-4 w-4 text-[#B87314] shrink-0 mt-0.5" />;
    if (tone === 'error') return <AlertCircle className="h-4 w-4 text-[#C43E20] shrink-0 mt-0.5" />;
    return <Info className="h-4 w-4 text-[#17645F] shrink-0 mt-0.5" />;
  };

  const borderFor = (tone: ToastTone) => {
    if (tone === 'success') return 'border-[#B9D3D0] bg-[#FFFCF8]';
    if (tone === 'warning') return 'border-[#E6CE9E] bg-[#FFFCF8]';
    if (tone === 'error') return 'border-[#F2BFA9] bg-[#FFFCF8]';
    return 'border-[#D2C8BC] bg-[#FFFCF8]';
  };

  return (
    <ToastContext.Provider value={{ notify }}>
      {children}
      <div
        className="pointer-events-none fixed right-4 bottom-4 left-4 z-40 flex flex-col gap-2.5 sm:right-6 sm:bottom-6 sm:left-auto sm:w-full sm:max-w-sm"
        aria-live="polite"
      >
        <AnimatePresence initial={false}>
          {items.map((item) => (
            <motion.div
              key={item.id}
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.97 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className={`pointer-events-auto flex items-start gap-3 rounded-2xl border p-4 shadow-lg shadow-[#202B29]/8 ${borderFor(item.tone)}`}
            >
              {iconFor(item.tone)}
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-[#202B29]">{item.title}</p>
                {item.description ? (
                  <p className="mt-0.5 text-xs leading-relaxed text-[#5E645F]">{item.description}</p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                className="rounded-lg p-1 text-[#777B75] transition-colors hover:bg-[#ECE5DC] hover:text-[#202B29] cursor-pointer"
                aria-label="Dismiss notification"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within ToastProvider');
  }
  return ctx;
}
