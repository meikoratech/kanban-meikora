import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Field({ label, hint, className, ...props }: ComponentProps<"input"> & { label: string; hint?: string }) {
  return (
    <label className="block space-y-1 text-sm">
      <span className="font-medium">{label}</span>
      <input
        {...props}
        className={cn(
          "w-full rounded-lg border border-input bg-background p-2 text-base shadow-xs transition-[border-color,box-shadow] outline-none placeholder:text-muted-foreground focus:border-primary/60 focus:ring-3 focus:ring-primary/15",
          className,
        )}
      />
      {hint && <span className="block text-muted-foreground">{hint}</span>}
    </label>
  );
}

export function SubmitButton({ children }: { children: React.ReactNode }) {
  return (
    <button className="w-full rounded-lg bg-primary p-2 font-medium text-primary-foreground shadow-sm shadow-primary/30 transition-colors hover:bg-primary/85 active:translate-y-px">
      {children}
    </button>
  );
}

export function ErrorMessage({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
      {children}
    </p>
  );
}

export function SuccessMessage({ children }: { children: React.ReactNode }) {
  return (
    <p role="status" className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-400">
      {children}
    </p>
  );
}
