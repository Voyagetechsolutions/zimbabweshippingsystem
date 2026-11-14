import { Info } from 'lucide-react';

export function BookingFieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return <p id={`${id}-error`} className="mt-1.5 flex items-start gap-1.5 text-sm text-amber-800 dark:text-amber-200">
    <Info aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
    <span>{message}</span>
  </p>;
}

export function BookingNotice({ message }: { message?: string }) {
  if (!message) return null;
  return <div role="alert" className="mb-4 flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
    <Info aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-300" />
    <span>{message}</span>
  </div>;
}
