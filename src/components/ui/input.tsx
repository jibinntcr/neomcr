import * as React from "react";
import { cn } from "@/lib/utils";

const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, type, ...props }, ref) => {
  return (
    <input
      type={type}
      className={cn(
        "block h-12 w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3.5 text-[15px] text-slate-900 shadow-[inset_0_1px_2px_rgba(15,23,42,0.04)] transition placeholder:text-slate-400 hover:border-slate-300 focus-visible:outline-none focus-visible:border-[#C89B3C] focus-visible:ring-4 focus-visible:ring-[#C89B3C]/20 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:opacity-70 [&::-webkit-date-and-time-value]:text-left [&::-webkit-datetime-edit]:p-0",
        className
      )}
      ref={ref}
      {...props}
    />
  );
});
Input.displayName = "Input";

export { Input };
