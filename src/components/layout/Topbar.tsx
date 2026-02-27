"use client";

import { Bell, Search } from "lucide-react";

export default function Topbar() {
  return (
    <header className="flex h-16 items-center justify-between border-b border-brand-border bg-brand-navy px-6">
      {/* Search */}
      <div className="flex items-center gap-2 rounded-lg border border-brand-border bg-brand-navy-secondary px-3 py-2 text-sm text-brand-dim">
        <Search className="h-4 w-4" />
        <input
          type="text"
          placeholder="Search anything..."
          className="w-64 bg-transparent outline-none placeholder:text-brand-dim"
        />
      </div>

      {/* Right side */}
      <div className="flex items-center gap-4">
        <button className="relative rounded-lg p-2 text-brand-dim hover:bg-white/5 hover:text-white">
          <Bell className="h-5 w-5" />
          <span className="absolute -top-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-brand-red text-[10px] font-bold text-white">
            3
          </span>
        </button>
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-blue text-sm font-semibold text-white">
            JO
          </div>
        </div>
      </div>
    </header>
  );
}
