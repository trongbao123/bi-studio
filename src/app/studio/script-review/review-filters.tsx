"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { startTransition, useOptimistic, type ChangeEvent } from "react";

type Option = { value: string; label: string };
type Filter = { name: string; label: string; options: Option[] };

export function ReviewFilters({ fields }: { fields: Filter[] }) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();

  const [selection, setSelection] = useOptimistic(params.toString());
  const selected = new URLSearchParams(selection);

  function apply(event: ChangeEvent<HTMLSelectElement>) {
    const form = event.currentTarget.form;
    if (!form) return;
    const query = new URLSearchParams(params.toString());
    query.delete("page");
    for (const [name, value] of new FormData(form)) {
      if (value) query.set(name, String(value));
      else query.delete(name);
    }
    startTransition(() => {
      setSelection(query.toString());
      router.replace(query.size ? `${path}?${query}` : path, { scroll: false });
    });
  }

  return <form className="glass grid gap-4 rounded-xl border border-border p-4 sm:grid-cols-3">
    {fields.map(field => <label key={field.name} className="text-xs text-muted">{field.label}
      <select name={field.name} value={selected.get(field.name) ?? field.options[0].value} onChange={apply} className="mt-1 block w-full rounded-md border border-border bg-surface-1 px-3 py-2 text-sm text-foreground">
        {field.options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>)}
  </form>;
}
