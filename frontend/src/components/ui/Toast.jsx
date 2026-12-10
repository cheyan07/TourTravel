import { useState, useEffect, useCallback } from 'react';
import { X, CheckCircle, AlertCircle, Info } from 'lucide-react';

const icons = {
  success: CheckCircle,
  error: AlertCircle,
  info: Info,
};

let globalShowToast = () => {};

export function showToast(type, message, duration = 5000) {
  globalShowToast(type, message, duration);
}

export default function Toast() {
  const [toasts, setToasts] = useState([]);

  const addToast = useCallback((type, message, duration = 5000) => {
    const id = Date.now();
    setToasts(prev => [...prev, { id, type, message }]);
    if (duration > 0) {
      setTimeout(() => {
        setToasts(prev => prev.filter(t => t.id !== id));
      }, duration);
    }
  }, []);

  useEffect(() => {
    globalShowToast = addToast;
  }, [addToast]);

  const removeToast = id => {
    setToasts(prev => prev.filter(t => t.id !== id));
  };

  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-6 right-6 z-[100] flex flex-col gap-2 max-w-sm">
      {toasts.map(toast => {
        const Icon = icons[toast.type] || Info;
        const isSuccess = toast.type === 'success';
        const isError = toast.type === 'error';

        return (
          <div
            key={toast.id}
            className={`flex items-center gap-3 px-4 py-3 bg-[#121212] dark:bg-[#202421] text-white border ${
              isSuccess ? 'border-[#63F76B]' : isError ? 'border-red-500' : 'border-[#3A413B]'
            } shadow-lg animate-fade-in font-mono text-xs`}
          >
            <Icon
              className={`w-4 h-4 flex-shrink-0 ${
                isSuccess ? 'text-[#63F76B]' : isError ? 'text-red-400' : 'text-[#63F76B]'
              }`}
            />
            <p className="flex-1 font-sans text-xs leading-snug">{toast.message}</p>
            <button
              onClick={() => removeToast(toast.id)}
              className="p-1 hover:bg-white/10 transition-colors flex-shrink-0 text-[#8C938D] hover:text-white"
              aria-label="Close Notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
