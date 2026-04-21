"use client";

import React, { forwardRef } from "react";
import { Search, X } from "lucide-react";

interface GlowSearchProps {
  value: string;
  onChange: (v: string) => void;
  onClear: () => void;
  onFocus?: () => void;
  placeholder?: string;
  className?: string;
}

const GlowSearch = forwardRef<HTMLInputElement, GlowSearchProps>(
  ({ value, onChange, onClear, onFocus, placeholder = "Поиск...", className = "" }, ref) => {
    return (
      <div className={`relative w-full max-w-md ${className}`}>
        {/* Glow wrapper */}
        <div className="relative flex items-center justify-center group">
          {/* Layer 1 — outer conic glow */}
          <div
            className="absolute z-[-1] inset-0 overflow-hidden rounded-xl blur-[3px]
                        before:absolute before:content-[''] before:z-[-2] before:w-[999px] before:h-[999px]
                        before:bg-no-repeat before:top-1/2 before:left-1/2 before:-translate-x-1/2 before:-translate-y-1/2 before:rotate-60
                        before:bg-[conic-gradient(#000,#402fb5_5%,#000_38%,#000_50%,#cf30aa_60%,#000_87%)]
                        before:transition-all before:duration-[2000ms]
                        group-hover:before:rotate-[-120deg]
                        group-focus-within:before:rotate-[420deg] group-focus-within:before:duration-[4000ms]"
          />
          {/* Layer 2 */}
          <div
            className="absolute z-[-1] inset-[1px] overflow-hidden rounded-xl blur-[3px]
                        before:absolute before:content-[''] before:z-[-2] before:w-[600px] before:h-[600px]
                        before:bg-no-repeat before:top-1/2 before:left-1/2 before:-translate-x-1/2 before:-translate-y-1/2 before:rotate-[82deg]
                        before:bg-[conic-gradient(rgba(0,0,0,0),#18116a,rgba(0,0,0,0)_10%,rgba(0,0,0,0)_50%,#6e1b60,rgba(0,0,0,0)_60%)]
                        before:transition-all before:duration-[2000ms]
                        group-hover:before:rotate-[-98deg]
                        group-focus-within:before:rotate-[442deg] group-focus-within:before:duration-[4000ms]"
          />
          {/* Layer 3 */}
          <div
            className="absolute z-[-1] inset-[1px] overflow-hidden rounded-xl blur-[3px]
                        before:absolute before:content-[''] before:z-[-2] before:w-[600px] before:h-[600px]
                        before:bg-no-repeat before:top-1/2 before:left-1/2 before:-translate-x-1/2 before:-translate-y-1/2 before:rotate-[82deg]
                        before:bg-[conic-gradient(rgba(0,0,0,0),#18116a,rgba(0,0,0,0)_10%,rgba(0,0,0,0)_50%,#6e1b60,rgba(0,0,0,0)_60%)]
                        before:transition-all before:duration-[2000ms]
                        group-hover:before:rotate-[-98deg]
                        group-focus-within:before:rotate-[442deg] group-focus-within:before:duration-[4000ms]"
          />
          {/* Layer 4 — bright inner */}
          <div
            className="absolute z-[-1] inset-[3px] overflow-hidden rounded-lg blur-[2px]
                        before:absolute before:content-[''] before:z-[-2] before:w-[600px] before:h-[600px]
                        before:bg-no-repeat before:top-1/2 before:left-1/2 before:-translate-x-1/2 before:-translate-y-1/2 before:rotate-[83deg]
                        before:bg-[conic-gradient(rgba(0,0,0,0)_0%,#a099d8,rgba(0,0,0,0)_8%,rgba(0,0,0,0)_50%,#dfa2da,rgba(0,0,0,0)_58%)]
                        before:brightness-[1.4] before:transition-all before:duration-[2000ms]
                        group-hover:before:rotate-[-97deg]
                        group-focus-within:before:rotate-[443deg] group-focus-within:before:duration-[4000ms]"
          />
          {/* Layer 5 — sharp inner ring */}
          <div
            className="absolute z-[-1] inset-[5px] overflow-hidden rounded-xl blur-[0.5px]
                        before:absolute before:content-[''] before:z-[-2] before:w-[600px] before:h-[600px]
                        before:bg-no-repeat before:top-1/2 before:left-1/2 before:-translate-x-1/2 before:-translate-y-1/2 before:rotate-70
                        before:bg-[conic-gradient(#1c191c,#402fb5_5%,#1c191c_14%,#1c191c_50%,#cf30aa_60%,#1c191c_64%)]
                        before:brightness-[1.3] before:transition-all before:duration-[2000ms]
                        group-hover:before:rotate-[-110deg]
                        group-focus-within:before:rotate-[430deg] group-focus-within:before:duration-[4000ms]"
          />

          {/* Main input area */}
          <div className="relative w-full group">
            <input
              ref={ref}
              type="text"
              value={value}
              onChange={(e) => onChange(e.target.value)}
              onFocus={onFocus}
              placeholder={placeholder}
              className="w-full h-14 rounded-lg bg-[#010201] border-none text-white pl-12 pr-12 text-base
                         focus:outline-none placeholder-gray-400 transition-all"
            />

            {/* Search icon */}
            <div className="absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none text-white/40">
              <Search className="h-5 w-5" />
            </div>

            {/* Clear button */}
            {value && (
              <button
                type="button"
                onClick={onClear}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-white/40 hover:text-white/80
                           transition-colors z-10"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }
);

GlowSearch.displayName = "GlowSearch";

export default GlowSearch;
