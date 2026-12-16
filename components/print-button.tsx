"use client";

/** Opens the browser's print dialog, where the family statement can be saved as a PDF. */
export function PrintButton({ label }: { label: string }) {
  return (
    <button type="button" onClick={() => window.print()} className="rounded-lg border border-line bg-paper px-3 py-1.5 text-[13px] text-navy hover:bg-ivory">
      {label}
    </button>
  );
}
