"use client";

import React from "react";

interface HighlightTextProps {
  text: string;
  query: string;
  className?: string;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function HighlightText({ text, query, className }: HighlightTextProps) {
  const cleanTokens = query
    .trim()
    .split(/[\s,\-/]+/)
    .filter((t) => t && !t.includes(":") && t.length >= 2);

  if (!text || cleanTokens.length === 0) {
    return <span className={className}>{text}</span>;
  }

  const pattern = new RegExp(
    `(${cleanTokens.map(escapeRegExp).join("|")})`,
    "gi"
  );
  const parts = text.split(pattern);

  return (
    <span className={className}>
      {parts.map((part, idx) =>
        pattern.test(part) ? (
          <mark
            key={idx}
            className="rounded-xs bg-[#F2CF7D]/60 text-[#0B1D3A] px-0.5 font-bold"
          >
            {part}
          </mark>
        ) : (
          <React.Fragment key={idx}>{part}</React.Fragment>
        )
      )}
    </span>
  );
}
