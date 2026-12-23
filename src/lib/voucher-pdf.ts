import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import {
  amountToIndianWords,
  formatDisplayDate,
  formatINR,
  formatNumberIN,
} from "@/lib/format";
import {
  AUTHORIZED_SIGNATURE_ASPECT,
  AUTHORIZED_SIGNATURE_DATA_URL,
} from "@/lib/signature-asset";
import type { VoucherRecord } from "@/types/fleet";

/**
 * STRICT CUSTOMER-FACING VOUCHER PAYLOAD
 * Structurally and at runtime strips any private financial properties.
 */
export interface CustomerSafeVoucherPdfInput {
  voucher_number: string;
  version: number;
  voucher_date: string;
  status: string;
  customer_name: string;
  sourcing_company: string;
  loading_location: string;
  destination: string;
  vehicle_number: string;
  vehicle_capacity: string;
  driver_name: string;
  driver_mobile: string;
  material_description: string;
  items_snapshot: Array<{
    product_category: string;
    material_description: string;
    sheets: number;
    weight_mt: number;
    remarks?: string;
  }>;
  total_sheets: number;
  total_weight_mt: number;
  lorry_hire_amount: number;
  amount_in_words: string;
  remarks?: string;
}

const FORBIDDEN_PRIVATE_KEYS = [
  "actual_transport_cost",
  "expected_margin",
  "freight_margin",
  "manual_adjustment",
  "amount_collected",
  "pending_balance",
  "collection_status",
] as const;

export function sanitizeVoucherForCustomer(
  voucher: VoucherRecord
): CustomerSafeVoucherPdfInput {
  // Explicitly pick ONLY customer-safe fields so internal keys can never leak
  const safe: CustomerSafeVoucherPdfInput = {
    voucher_number: voucher.voucher_number,
    version: voucher.version || 1,
    voucher_date: voucher.voucher_date,
    status: voucher.status,
    customer_name: voucher.customer_name,
    sourcing_company: voucher.sourcing_company || "LORRYFLEET LOGISTICS",
    loading_location: voucher.loading_location,
    destination: voucher.destination,
    vehicle_number: voucher.vehicle_number,
    vehicle_capacity: voucher.vehicle_capacity || "19 MT",
    driver_name: voucher.driver_name,
    driver_mobile: voucher.driver_mobile,
    material_description: voucher.material_description,
    items_snapshot: (voucher.items_snapshot || []).map((item) => ({
      product_category: item.product_category,
      material_description: item.material_description,
      sheets: Number(item.sheets || 0),
      weight_mt: Number(item.weight_mt || 0),
      remarks: item.remarks || "",
    })),
    total_sheets: Number(voucher.total_sheets || 0),
    total_weight_mt: Number(voucher.total_weight_mt || 0),
    lorry_hire_amount: Number(voucher.lorry_hire_amount || 0),
    amount_in_words:
      voucher.amount_in_words ||
      amountToIndianWords(Number(voucher.lorry_hire_amount || 0)),
    remarks: voucher.remarks || "",
  };

  for (const key of FORBIDDEN_PRIVATE_KEYS) {
    if (key in (safe as unknown as Record<string, unknown>)) {
      delete (safe as unknown as Record<string, unknown>)[key];
    }
  }

  return safe;
}

let cachedFontRegularB64: string | null = null;
let cachedFontBoldB64: string | null = null;

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  let binary = "";
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return typeof btoa !== "undefined"
    ? btoa(binary)
    : Buffer.from(buffer).toString("base64");
}

async function loadUnicodeFonts(): Promise<{
  regular: string | null;
  bold: string | null;
}> {
  if (cachedFontRegularB64 && cachedFontBoldB64) {
    return { regular: cachedFontRegularB64, bold: cachedFontBoldB64 };
  }

  try {
    if (typeof window !== "undefined") {
      const [regRes, boldRes] = await Promise.all([
        fetch("/fonts/Roboto-Regular.ttf"),
        fetch("/fonts/Roboto-Bold.ttf"),
      ]);
      if (regRes.ok && boldRes.ok) {
        const [regBuf, boldBuf] = await Promise.all([
          regRes.arrayBuffer(),
          boldRes.arrayBuffer(),
        ]);
        cachedFontRegularB64 = arrayBufferToBase64(regBuf);
        cachedFontBoldB64 = arrayBufferToBase64(boldBuf);
      }
    } else {
      // Server / Vitest Node environment
      const fs = await import("node:fs");
      const path = await import("node:path");
      const regPath = path.join(
        process.cwd(),
        "public",
        "fonts",
        "Roboto-Regular.ttf"
      );
      const boldPath = path.join(
        process.cwd(),
        "public",
        "fonts",
        "Roboto-Bold.ttf"
      );
      if (fs.existsSync(regPath) && fs.existsSync(boldPath)) {
        cachedFontRegularB64 = fs.readFileSync(regPath).toString("base64");
        cachedFontBoldB64 = fs.readFileSync(boldPath).toString("base64");
      }
    }
  } catch {
    // Graceful fallback to built-in Helvetica if font fetch ever fails
  }

  return { regular: cachedFontRegularB64, bold: cachedFontBoldB64 };
}

/**
 * Generates an A4 Portrait (210mm × 297mm) Lorry Hire Voucher jsPDF document.
 * Designed for executive Navy & Gold branding AND crisp B&W laser/inkjet printing.
 */
export async function buildLorryHireVoucherPdf(
  rawVoucher: VoucherRecord
): Promise<jsPDF> {
  const v = sanitizeVoucherForCustomer(rawVoucher);

  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
    compress: false, // Keep stream readable & crisp for fast printing and verification
  });

  const fonts = await loadUnicodeFonts();
  let fontFamily = "helvetica";
  if (fonts.regular && fonts.bold) {
    doc.addFileToVFS("Roboto-Regular.ttf", fonts.regular);
    doc.addFont("Roboto-Regular.ttf", "Roboto", "normal");
    doc.addFileToVFS("Roboto-Bold.ttf", fonts.bold);
    doc.addFont("Roboto-Bold.ttf", "Roboto", "bold");
    fontFamily = "Roboto";
  }

  const currencyPrefix = fontFamily === "Roboto" ? "₹" : "Rs. ";
  const pageWidth = 210;
  const pageHeight = 297;
  const margin = 14;
  const contentWidth = pageWidth - margin * 2; // 182mm

  // Brand Palette (High-contrast for both color and black-and-white printers)
  const NAVY: [number, number, number] = [11, 29, 58]; // #0B1D3A
  const GOLD: [number, number, number] = [196, 148, 52]; // #C49434
  const SLATE_DARK: [number, number, number] = [24, 34, 48];
  const SLATE_MUTED: [number, number, number] = [85, 98, 116];
  const BORDER_GREY: [number, number, number] = [198, 206, 218];
  const LIGHT_BG: [number, number, number] = [247, 249, 252];

  // Outer Printable A4 Frame
  doc.setDrawColor(...NAVY);
  doc.setLineWidth(0.5);
  doc.rect(10, 10, pageWidth - 20, pageHeight - 20);

  doc.setDrawColor(...GOLD);
  doc.setLineWidth(0.25);
  doc.rect(11.3, 11.3, pageWidth - 22.6, pageHeight - 22.6);

  // =========================================================================
  // 1. HEADER BAND (White printable background with Navy & Gold accents)
  // =========================================================================
  doc.setFillColor(...NAVY);
  doc.rect(margin, 14, contentWidth, 24, "F");

  // Warm Gold accent bar under Navy header
  doc.setFillColor(...GOLD);
  doc.rect(margin, 38, contentWidth, 2.2, "F");

  const companyHeading = (v.sourcing_company || "LORRYFLEET LOGISTICS").toUpperCase();
  const initials =
    companyHeading
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0])
      .join("") || "LF";

  // Brand emblem box
  doc.setFillColor(...GOLD);
  doc.roundedRect(margin + 4, 18, 14, 15, 1.5, 1.5, "F");
  doc.setFont(fontFamily, "bold");
  doc.setFontSize(13);
  doc.setTextColor(...NAVY);
  doc.text(initials, margin + 11, 27.5, { align: "center" });

  // Company & Document Heading
  doc.setTextColor(255, 255, 255);
  doc.setFont(fontFamily, "bold");
  doc.setFontSize(17);
  doc.text(companyHeading, margin + 22, 24);

  doc.setFont(fontFamily, "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(226, 232, 240);
  doc.text(
    "Engineered Wood Panels Trading & Interstate Distribution  |  Kerala, India",
    margin + 22,
    30.2
  );

  // Right badge inside header: LORRY HIRE VOUCHER
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(pageWidth - margin - 58, 18.5, 54, 14, 1.5, 1.5, "F");
  doc.setTextColor(...NAVY);
  doc.setFont(fontFamily, "bold");
  doc.setFontSize(10.5);
  doc.text("LORRY HIRE VOUCHER", pageWidth - margin - 31, 26.8, {
    align: "center",
  });

  // =========================================================================
  // 2. VOUCHER IDENTIFIER BAR
  // =========================================================================
  let y = 44;
  doc.setFillColor(...LIGHT_BG);
  doc.setDrawColor(...BORDER_GREY);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, y, contentWidth, 14, 1.5, 1.5, "FD");

  doc.setFont(fontFamily, "normal");
  doc.setFontSize(8);
  doc.setTextColor(...SLATE_MUTED);
  doc.text("VOUCHER NUMBER", margin + 4, y + 5);
  doc.text("VOUCHER DATE", margin + 66, y + 5);
  doc.text("SOURCING COMPANY", margin + 122, y + 5);

  doc.setFont(fontFamily, "bold");
  doc.setFontSize(11);
  doc.setTextColor(...NAVY);
  const versionSuffix = v.version > 1 ? ` (Rev ${v.version})` : "";
  doc.text(`${v.voucher_number}${versionSuffix}`, margin + 4, y + 11);

  doc.setFontSize(10.5);
  doc.setTextColor(...SLATE_DARK);
  doc.text(formatDisplayDate(v.voucher_date), margin + 66, y + 11);
  doc.text(v.sourcing_company || "LORRYFLEET LOGISTICS", margin + 122, y + 11);

  // =========================================================================
  // 3. TWO-COLUMN BOOKING & VEHICLE DETAILS GRID
  // =========================================================================
  y = 63;
  const colGap = 4;
  const colWidth = (contentWidth - colGap) / 2; // 89mm each
  const boxHeight = 46;

  // Left Box: Consignee & Route Information
  doc.setDrawColor(...BORDER_GREY);
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(margin, y, colWidth, boxHeight, 1.5, 1.5, "FD");

  doc.setFillColor(...NAVY);
  doc.rect(margin, y, colWidth, 7.5, "F");
  doc.setFont(fontFamily, "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(255, 255, 255);
  doc.text("CONSIGNEE & ROUTE DETAILS", margin + 3.5, y + 5.1);

  const drawKeyValue = (
    boxX: number,
    rowY: number,
    label: string,
    value: string,
    highlight = false
  ) => {
    doc.setFont(fontFamily, "normal");
    doc.setFontSize(8);
    doc.setTextColor(...SLATE_MUTED);
    doc.text(label, boxX + 3.5, rowY);

    doc.setFont(fontFamily, highlight ? "bold" : "normal");
    doc.setFontSize(highlight ? 10 : 9.2);
    doc.setTextColor(...(highlight ? NAVY : SLATE_DARK));
    const wrapped = doc.splitTextToSize(value || "—", colWidth - 34);
    doc.text(wrapped[0] || "—", boxX + 31, rowY);
  };

  drawKeyValue(margin, y + 14.5, "Customer:", v.customer_name, true);
  drawKeyValue(margin, y + 23.5, "Loading From:", v.loading_location);
  drawKeyValue(margin, y + 32.5, "Destination:", v.destination, true);
  drawKeyValue(margin, y + 41.5, "Voucher Status:", v.status.toUpperCase());

  // Right Box: Vehicle & Driver Particulars
  const rightX = margin + colWidth + colGap;
  doc.setDrawColor(...BORDER_GREY);
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(rightX, y, colWidth, boxHeight, 1.5, 1.5, "FD");

  doc.setFillColor(...NAVY);
  doc.rect(rightX, y, colWidth, 7.5, "F");
  doc.setFont(fontFamily, "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(255, 255, 255);
  doc.text("VEHICLE & DRIVER DETAILS", rightX + 3.5, y + 5.1);

  drawKeyValue(rightX, y + 14.5, "Vehicle No:", v.vehicle_number, true);
  drawKeyValue(rightX, y + 23.5, "Truck Capacity:", v.vehicle_capacity || "19 MT");
  drawKeyValue(rightX, y + 32.5, "Driver Name:", v.driver_name, true);
  drawKeyValue(rightX, y + 41.5, "Driver Mobile:", v.driver_mobile);

  // =========================================================================
  // 4. MATERIAL & CARGO TABLE
  // =========================================================================
  y = 114;
  doc.setFont(fontFamily, "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(...NAVY);
  doc.text("CONSIGNMENT & MATERIAL PARTICULARS", margin, y);

  const tableItems =
    v.items_snapshot && v.items_snapshot.length > 0
      ? v.items_snapshot
      : [
          {
            product_category: v.material_description,
            material_description: v.material_description,
            sheets: v.total_sheets,
            weight_mt: v.total_weight_mt,
            remarks: v.remarks || "",
          },
        ];

  const tableBody = tableItems.map((item, idx) => [
    String(idx + 1),
    item.product_category || "Engineered Panels",
    item.material_description || item.product_category,
    formatNumberIN(item.sheets, 0),
    `${formatNumberIN(item.weight_mt, Number.isInteger(item.weight_mt) ? 0 : 2)} MT`,
    item.remarks || "Standard Bundle Packing",
  ]);

  autoTable(doc, {
    startY: y + 2.5,
    margin: { left: margin, right: margin },
    head: [
      [
        "#",
        "Product Category",
        "Material Description",
        "Total Sheets",
        "Weight (MT)",
        "Packing / Remarks",
      ],
    ],
    body: tableBody,
    foot: [
      [
        "",
        "TOTAL LOADED CARGO",
        "",
        formatNumberIN(v.total_sheets, 0),
        `${formatNumberIN(
          v.total_weight_mt,
          Number.isInteger(v.total_weight_mt) ? 0 : 2
        )} MT`,
        "",
      ],
    ],
    theme: "grid",
    styles: {
      font: fontFamily,
      fontSize: 8.8,
      cellPadding: 3,
      textColor: SLATE_DARK,
      lineColor: BORDER_GREY,
      lineWidth: 0.25,
    },
    headStyles: {
      fillColor: NAVY,
      textColor: [255, 255, 255],
      fontStyle: "bold",
      fontSize: 8.5,
    },
    footStyles: {
      fillColor: LIGHT_BG,
      textColor: NAVY,
      fontStyle: "bold",
      fontSize: 9.2,
    },
    columnStyles: {
      0: { cellWidth: 10, halign: "center" },
      1: { cellWidth: 36 },
      2: { cellWidth: 50 },
      3: { cellWidth: 24, halign: "right" },
      4: { cellWidth: 24, halign: "right" },
      5: { cellWidth: 38 },
    },
  });

  const finalTableY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable
      ?.finalY || y + 36;

  // =========================================================================
  // 5. PROMINENT TOTAL LORRY HIRE FREIGHT BOX (Customer Freight ONLY)
  // =========================================================================
  let fy = finalTableY + 7;

  doc.setDrawColor(...NAVY);
  doc.setLineWidth(0.6);
  doc.setFillColor(...LIGHT_BG);
  doc.roundedRect(margin, fy, contentWidth, 26, 2, 2, "FD");

  // Gold left stripe
  doc.setFillColor(...GOLD);
  doc.rect(margin, fy, 3.2, 26, "F");

  doc.setFont(fontFamily, "bold");
  doc.setFontSize(9);
  doc.setTextColor(...NAVY);
  doc.text("TOTAL LORRY HIRE AMOUNT PAYABLE (INR)", margin + 7, fy + 7.5);

  doc.setFont(fontFamily, "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...SLATE_MUTED);
  doc.text("Amount in Words:", margin + 7, fy + 14.5);

  doc.setFont(fontFamily, "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(...SLATE_DARK);
  const wordsLines = doc.splitTextToSize(v.amount_in_words, 115);
  doc.text(wordsLines[0] || v.amount_in_words, margin + 7, fy + 20.5);

  // Prominent right-aligned INR amount pill
  doc.setFillColor(...NAVY);
  doc.roundedRect(pageWidth - margin - 58, fy + 4.5, 53, 17, 1.8, 1.8, "F");

  doc.setFont(fontFamily, "bold");
  doc.setFontSize(15.5);
  doc.setTextColor(255, 255, 255);
  const formattedHire = formatINR(v.lorry_hire_amount, {
    decimals: 0,
    prefix: currencyPrefix,
  });
  doc.text(formattedHire, pageWidth - margin - 31.5, fy + 15.2, {
    align: "center",
  });

  // =========================================================================
  // 6. REMARKS & DRIVER UNDERTAKING / TRANSIT TERMS
  // =========================================================================
  fy += 33;
  if (v.remarks) {
    doc.setFont(fontFamily, "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(...NAVY);
    doc.text("DISPATCH REMARKS:", margin, fy);

    doc.setFont(fontFamily, "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(...SLATE_DARK);
    const remarkLines = doc.splitTextToSize(v.remarks, contentWidth - 36);
    doc.text(remarkLines.slice(0, 2), margin + 35, fy);
    fy += 9;
  }

  doc.setDrawColor(...BORDER_GREY);
  doc.setLineWidth(0.25);
  doc.roundedRect(margin, fy, contentWidth, 24, 1.5, 1.5, "S");

  doc.setFont(fontFamily, "bold");
  doc.setFontSize(8.2);
  doc.setTextColor(...NAVY);
  doc.text("DRIVER & TRANSPORTER UNDERTAKING:", margin + 3.5, fy + 5.5);

  doc.setFont(fontFamily, "normal");
  doc.setFontSize(7.8);
  doc.setTextColor(...SLATE_MUTED);
  const terms = [
    "1. Received the above engineered wood panel consignment in sound, dry condition with full bundle & sheet count verified at loading bay.",
    "2. Vehicle cargo bed must remain covered with double waterproof tarpaulin throughout interstate transit until consignee unloading.",
    "3. Balance lorry hire settlement is subject to clean Proof of Delivery (POD) acknowledgement signed and stamped by the consignee.",
  ];
  doc.text(terms[0], margin + 3.5, fy + 10.8);
  doc.text(terms[1], margin + 3.5, fy + 15.6);
  doc.text(terms[2], margin + 3.5, fy + 20.4);

  // =========================================================================
  // 7. SIGNATURE SPACES (Fixed cleanly near bottom of A4 sheet)
  // =========================================================================
  const sigBoxHeight = 35;
  const sigY = Math.min(Math.max(fy + 28, 236), 243);
  const sigBoxWidth = (contentWidth - 12) / 2;
  const sigLineOffset = 25.5;

  // Driver signature box (left — open for physical driver signature)
  doc.setDrawColor(...BORDER_GREY);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, sigY, sigBoxWidth, sigBoxHeight, 1.5, 1.5, "S");
  doc.line(
    margin + 8,
    sigY + sigLineOffset,
    margin + sigBoxWidth - 8,
    sigY + sigLineOffset
  );

  doc.setFont(fontFamily, "bold");
  doc.setFontSize(8.8);
  doc.setTextColor(...NAVY);
  doc.text("DRIVER SIGNATURE", margin + sigBoxWidth / 2, sigY + 29.8, {
    align: "center",
  });
  doc.setFont(fontFamily, "normal");
  doc.setFontSize(7.6);
  doc.setTextColor(...SLATE_MUTED);
  doc.text(
    `${v.driver_name} (${v.driver_mobile})`,
    margin + sigBoxWidth / 2,
    sigY + 33.4,
    { align: "center" }
  );

  // Authorized Signatory box (right — pre-signed with company authorized signature)
  const authX = margin + sigBoxWidth + 12;
  doc.roundedRect(authX, sigY, sigBoxWidth, sigBoxHeight, 1.5, 1.5, "S");
  doc.setFont(fontFamily, "bold");
  doc.setFontSize(8);
  doc.setTextColor(...NAVY);
  doc.text(`For ${companyHeading}`, authX + sigBoxWidth / 2, sigY + 5.2, {
    align: "center",
  });

  // Signature line drawn first so natural pen ink sits cleanly over it
  doc.line(
    authX + 8,
    sigY + sigLineOffset,
    authX + sigBoxWidth - 8,
    sigY + sigLineOffset
  );

  // Embed official Authorized Signatory handwritten signature
  const sigImgH = 19.5;
  const sigImgW = sigImgH * AUTHORIZED_SIGNATURE_ASPECT;
  const sigImgX = authX + (sigBoxWidth - sigImgW) / 2;
  const sigImgY = sigY + 6.2;
  doc.addImage(
    AUTHORIZED_SIGNATURE_DATA_URL,
    "PNG",
    sigImgX,
    sigImgY,
    sigImgW,
    sigImgH,
    "authorized_sig",
    "FAST"
  );

  doc.setFont(fontFamily, "bold");
  doc.setFontSize(8.8);
  doc.setTextColor(...NAVY);
  doc.text("AUTHORIZED SIGNATORY", authX + sigBoxWidth / 2, sigY + 29.8, {
    align: "center",
  });
  doc.setFont(fontFamily, "normal");
  doc.setFontSize(7.6);
  doc.setTextColor(...SLATE_MUTED);
  doc.text(
    "Dispatch & Logistics Control, Kerala",
    authX + sigBoxWidth / 2,
    sigY + 33.4,
    { align: "center" }
  );

  // Footer line inside A4 border
  doc.setFont(fontFamily, "normal");
  doc.setFontSize(7.2);
  doc.setTextColor(...SLATE_MUTED);
  doc.text(
    `LORRYFLEET Dispatch Document • Voucher ${v.voucher_number} • Customer Copy / Driver Copy`,
    pageWidth / 2,
    283,
    { align: "center" }
  );

  return doc;
}

export function getVoucherPdfFilename(voucher: VoucherRecord): string {
  const rev = voucher.version > 1 ? `-v${voucher.version}` : "";
  return `LorryFleet-Voucher-${voucher.voucher_number}${rev}.pdf`;
}

export async function generateVoucherPdfBlob(
  voucher: VoucherRecord
): Promise<Blob> {
  const doc = await buildLorryHireVoucherPdf(voucher);
  return doc.output("blob");
}

export async function downloadVoucherPdf(voucher: VoucherRecord): Promise<void> {
  const doc = await buildLorryHireVoucherPdf(voucher);
  doc.save(getVoucherPdfFilename(voucher));
}

export async function printVoucherPdf(voucher: VoucherRecord): Promise<void> {
  const doc = await buildLorryHireVoucherPdf(voucher);
  doc.autoPrint();
  const blob = doc.output("blob");
  const url = URL.createObjectURL(blob);
  const win = window.open(url, "_blank");
  if (!win) {
    // Fallback if popup blocked
    doc.save(getVoucherPdfFilename(voucher));
  }
}

export function buildWhatsAppVoucherMessage(voucher: VoucherRecord): string {
  const v = sanitizeVoucherForCustomer(voucher);
  return [
    `*${(v.sourcing_company || "LORRYFLEET").toUpperCase()} — LORRY HIRE VOUCHER*`,
    `Voucher No: *${v.voucher_number}*`,
    `Date: ${formatDisplayDate(v.voucher_date)}`,
    `Customer: *${v.customer_name}*`,
    `Loading: ${v.loading_location}`,
    `Destination: *${v.destination}*`,
    `Vehicle: *${v.vehicle_number}* (${v.vehicle_capacity})`,
    `Driver: ${v.driver_name} (${v.driver_mobile})`,
    `Material: ${v.material_description} (${formatNumberIN(v.total_sheets)} Sheets | ${v.total_weight_mt} MT)`,
    `Total Lorry Hire: *${formatINR(v.lorry_hire_amount)}* (${v.amount_in_words})`,
    ``,
    `Please carry the attached Lorry Hire Voucher PDF and obtain signed POD upon unloading.`,
  ].join("\n");
}

/**
 * Android Web Share API with PDF file attachment
 */
export async function shareVoucherPdfNative(
  voucher: VoucherRecord
): Promise<{ shared: boolean; method: "native" | "download" }> {
  const blob = await generateVoucherPdfBlob(voucher);
  const filename = getVoucherPdfFilename(voucher);
  const file = new File([blob], filename, { type: "application/pdf" });
  const text = buildWhatsAppVoucherMessage(voucher);

  if (
    typeof navigator !== "undefined" &&
    "share" in navigator &&
    "canShare" in navigator &&
    navigator.canShare({ files: [file] })
  ) {
    await navigator.share({
      title: `Lorry Hire Voucher ${voucher.voucher_number}`,
      text,
      files: [file],
    });
    return { shared: true, method: "native" };
  }

  // Fallback on desktop browsers without File Web Share support
  await downloadVoucherPdf(voucher);
  return { shared: true, method: "download" };
}

/**
 * WhatsApp sharing workflow:
 * 1. On Android smartphones supporting File Share, triggers the native share sheet
 *    with BOTH the prefilled WhatsApp message AND the attached A4 PDF file so the user
 *    can tap WhatsApp in one touch.
 * 2. On desktop or browsers without file-share, downloads the PDF for drag-and-drop attachment
 *    and opens WhatsApp (`wa.me`) prefilled with the driver's phone number and voucher summary.
 */
export async function shareVoucherViaWhatsApp(
  voucher: VoucherRecord,
  options?: { forceDirectLink?: boolean }
): Promise<{ mode: "native_with_pdf" | "wa_link_with_pdf_download" }> {
  const message = buildWhatsAppVoucherMessage(voucher);
  const blob = await generateVoucherPdfBlob(voucher);
  const filename = getVoucherPdfFilename(voucher);
  const file = new File([blob], filename, { type: "application/pdf" });

  const isMobileAndroidOrIOS =
    typeof navigator !== "undefined" &&
    /Android|iPhone|iPad/i.test(navigator.userAgent);

  if (
    !options?.forceDirectLink &&
    isMobileAndroidOrIOS &&
    typeof navigator !== "undefined" &&
    "share" in navigator &&
    "canShare" in navigator &&
    navigator.canShare({ files: [file] })
  ) {
    await navigator.share({
      title: `Lorry Hire Voucher ${voucher.voucher_number}`,
      text: message,
      files: [file],
    });
    return { mode: "native_with_pdf" };
  }

  // Download PDF automatically so operator has the attachment ready, then launch WhatsApp chat
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);

  const digits = (voucher.driver_mobile || "").replace(/\D/g, "");
  const phoneParam =
    digits.length === 10
      ? `91${digits}`
      : digits.length >= 11
      ? digits
      : "";
  const waUrl = phoneParam
    ? `https://wa.me/${phoneParam}?text=${encodeURIComponent(message)}`
    : `https://wa.me/?text=${encodeURIComponent(message)}`;
  window.open(waUrl, "_blank", "noopener,noreferrer");

  return { mode: "wa_link_with_pdf_download" };
}
