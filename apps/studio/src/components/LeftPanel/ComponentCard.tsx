import React from 'react';

type Props = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  icon: React.ReactNode;
  'data-component-id'?: string;
};

export function ComponentCard({ label, icon, ...props }: Props) {
  return (
    <button
      type="button"
      draggable
      title={label}
      className="flex h-16 w-full min-w-0 cursor-grab flex-col items-center justify-center gap-1 rounded border border-border px-0.5 transition-colors hover:border-[#6965db] hover:bg-accent focus-visible:border-primary active:cursor-grabbing"
      {...props}
    >
      <span className="mb-0.5 h-5 w-5 text-foreground">{icon}</span>
      <span className="w-full truncate text-center text-[11px] font-medium leading-tight text-foreground">
        {label}
      </span>
    </button>
  );
}
