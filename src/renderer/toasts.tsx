import * as RadixToast from '@radix-ui/react-toast';
import { X } from 'lucide-react';
import { useState, type ReactNode } from 'react';

type Toast = {
  title: string;
  description: string;
  /** In ms. */
  duration?: number;
  action?: ReactNode;
};

let add: (toast: Toast) => void = () => {};

export const showToast = (toast: Toast) => add(toast);

export const Toasts = () => {
  const [toasts, setToasts] = useState<(Toast & { id: number })[]>([]);
  add = (toast) =>
    setToasts((prev) => [{ ...toast, id: performance.now() }, ...prev]);
  return (
    <RadixToast.Provider>
      {toasts.map(({ id, title, description, duration, action }) => (
        <RadixToast.Root
          key={id}
          duration={duration}
          onOpenChange={() =>
            setToasts((prev) => prev.filter((toast) => toast.id !== id))
          }
          className="mt-4 group pointer-events-auto relative flex w-full flex-col gap-y-4 items-start justify-between overflow-hidden rounded-md p-6 pr-8 shadow-lg transition-all data-[swipe=cancel]:translate-x-0 data-[swipe=end]:translate-x-[var(--radix-toast-swipe-end-x)] data-[swipe=move]:translate-x-[var(--radix-toast-swipe-move-x)] data-[swipe=move]:transition-none animate-in slide-in-from-bottom-full border bg-popover text-popover-foreground border-popover-inset border-l-8 border-r-8 border-l-primary border-r-primary"
        >
          <div className="grid gap-1">
            <RadixToast.Title className="text-sm font-semibold">
              {title}
            </RadixToast.Title>
            <RadixToast.Description className="text-sm opacity-90">
              {description}
            </RadixToast.Description>
          </div>
          {action}
          <RadixToast.Close className="absolute right-2 top-2 rounded-md p-1 text-popover-foreground opacity-0 transition-opacity hover:text-popover-foreground/75 focus:opacity-100 focus:outline-none focus:ring-2 focus:ring-[#bb4420] group-hover:opacity-100">
            <X className="h-4 w-4" />
          </RadixToast.Close>
        </RadixToast.Root>
      ))}
      <RadixToast.Viewport className="fixed top-0 z-[100] flex max-h-screen w-full flex-col-reverse p-4 sm:bottom-0 sm:right-0 sm:top-auto sm:flex-col md:max-w-[420px]" />
    </RadixToast.Provider>
  );
};

/** Closes the toast it's in. */
export const ToastClose = RadixToast.Close;
