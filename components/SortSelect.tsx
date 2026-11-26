"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

export default function SortSelect({ value }: { value: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  return (
    <label className="sort-select">
      <span className="sr-only">Sort articles</span>
      <select
        value={value}
        onChange={(e) => {
          const q = new URLSearchParams(params.toString());
          q.delete("page");
          if (e.target.value === "recent") q.delete("sort");
          else q.set("sort", e.target.value);
          const s = q.toString();
          router.push(`${pathname}${s ? `?${s}` : ""}`);
        }}
      >
        <option value="recent">Most Recent</option>
        <option value="oldest">Oldest First</option>
      </select>
    </label>
  );
}
