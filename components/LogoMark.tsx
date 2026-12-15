import { Repeat2 } from "lucide-react";

export function LogoMark() {
  return (
    <span
      className="flex h-8 w-8 items-center justify-center rounded-lg bg-linear-to-br from-brand-600 to-accent-600 text-white shadow-sm shadow-brand-600/30"
      aria-hidden
    >
      <Repeat2 className="h-4.5 w-4.5" />
    </span>
  );
}
