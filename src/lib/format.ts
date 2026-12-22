import type { UserRole } from "@/types/fleet";

/**
 * Format numeric amount in Indian Rupee numbering format (e.g., ₹50,000 or ₹1,25,000)
 */
export function formatINR(
  amount: number | null | undefined,
  options?: { decimals?: number; prefix?: string }
): string {
  const safe = Number.isFinite(Number(amount)) ? Number(amount) : 0;
  const decimals = options?.decimals ?? 0;
  const prefix = options?.prefix ?? "₹";
  const isNegative = safe < 0;
  const formatted = Math.abs(safe).toLocaleString("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${isNegative ? "-" : ""}${prefix}${formatted}`;
}

export function formatNumberIN(
  value: number | null | undefined,
  decimals = 0
): string {
  const safe = Number.isFinite(Number(value)) ? Number(value) : 0;
  return safe.toLocaleString("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];

const TENS = [
  "",
  "",
  "Twenty",
  "Thirty",
  "Forty",
  "Fifty",
  "Sixty",
  "Seventy",
  "Eighty",
  "Ninety",
];

function twoDigitWords(n: number): string {
  if (n === 0) return "";
  if (n < 20) return ONES[n];
  const ten = Math.floor(n / 10);
  const one = n % 10;
  return `${TENS[ten]}${one ? ` ${ONES[one]}` : ""}`;
}

function threeDigitWords(n: number): string {
  if (n === 0) return "";
  const hundred = Math.floor(n / 100);
  const rest = n % 100;
  if (hundred && rest) {
    return `${ONES[hundred]} Hundred ${twoDigitWords(rest)}`;
  }
  if (hundred) {
    return `${ONES[hundred]} Hundred`;
  }
  return twoDigitWords(rest);
}

/**
 * Converts an INR amount to Indian currency words (Crores, Lakhs, Thousands, Paise)
 * Example: 50000 -> "Rupees Fifty Thousand Only"
 */
export function amountToIndianWords(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) {
    return "Rupees Zero Only";
  }

  const rounded = Math.round(amount * 100) / 100;
  const rupees = Math.floor(rounded);
  const paise = Math.round((rounded - rupees) * 100);

  const parts: string[] = [];
  let remaining = rupees;

  const crores = Math.floor(remaining / 10000000);
  if (crores > 0) {
    parts.push(`${threeDigitWords(crores)} Crore`);
    remaining %= 10000000;
  }

  const lakhs = Math.floor(remaining / 100000);
  if (lakhs > 0) {
    parts.push(`${twoDigitWords(lakhs)} Lakh`);
    remaining %= 100000;
  }

  const thousands = Math.floor(remaining / 1000);
  if (thousands > 0) {
    parts.push(`${twoDigitWords(thousands)} Thousand`);
    remaining %= 1000;
  }

  if (remaining > 0) {
    parts.push(threeDigitWords(remaining));
  }

  const rupeeWords = parts.length > 0 ? parts.join(" ") : "Zero";

  if (paise > 0) {
    return `Rupees ${rupeeWords} and ${twoDigitWords(paise)} Paise Only`;
  }
  return `Rupees ${rupeeWords} Only`;
}

export function formatDisplayDate(isoDate: string | null | undefined): string {
  if (!isoDate) return "—";
  const clean = isoDate.slice(0, 10);
  const [y, m, d] = clean.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  const months = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ];
  return `${d} ${months[m - 1]} ${y}`;
}

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function normalizeVehicleRegistration(raw: string): string {
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  // Match common Indian RTO pattern e.g. KL07AB1234 -> KL-07-AB-1234 or KL40P7788 -> KL-40-P-7788
  const match = cleaned.match(/^([A-Z]{2})(\d{1,2})([A-Z]{1,3})(\d{1,4})$/);
  if (match) {
    return `${match[1]}-${match[2].padStart(2, "0")}-${match[3]}-${match[4]}`;
  }
  return raw.toUpperCase().trim();
}

export function generateNextCode(
  prefix: "LF" | "DSP",
  existingCodes: string[],
  dateStr?: string
): string {
  const year = dateStr ? dateStr.slice(0, 4) : String(new Date().getFullYear());
  const pattern = new RegExp(`^${prefix}-${year}-(\\d+)$`);
  let maxSeq = 0;
  for (const code of existingCodes) {
    const m = code.match(pattern);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > maxSeq) maxSeq = n;
    }
  }
  return `${prefix}-${year}-${String(maxSeq + 1).padStart(4, "0")}`;
}

export function calculateFreightMargin(
  customerFreight: number,
  actualTransportCost: number,
  manualAdjustment = 0
): number {
  const cf = Number.isFinite(customerFreight) ? customerFreight : 0;
  const atc = Number.isFinite(actualTransportCost) ? actualTransportCost : 0;
  const adj = Number.isFinite(manualAdjustment) ? manualAdjustment : 0;
  return Math.round((cf - atc + adj) * 100) / 100;
}

// Role-Based Access Control (RBAC) permissions
export function canViewInternalFinancials(role: UserRole): boolean {
  return role === "administrator" || role === "accounts";
}

export function canCreateOrEditDispatch(role: UserRole): boolean {
  return role === "administrator" || role === "dispatch_operator";
}

export function canManageCollections(role: UserRole): boolean {
  return role === "administrator" || role === "accounts";
}

export function canApproveReleaseException(role: UserRole): boolean {
  return role === "administrator";
}

export function canEditMasterData(role: UserRole): boolean {
  return (
    role === "administrator" ||
    role === "dispatch_operator" ||
    role === "accounts"
  );
}

export function getRoleLabel(role: UserRole): string {
  switch (role) {
    case "administrator":
      return "Administrator";
    case "dispatch_operator":
      return "Dispatch Operator";
    case "accounts":
      return "Accounts & Finance";
    case "viewer":
      return "Read-Only Viewer";
  }
}
