# NEOM FLEET — NEOM PANELS Interstate Logistics & Lorry Hire Voucher System

**NEOM FLEET** is a production-grade, mobile-first logistics management web application (PWA) built for **NEOM PANELS** (Kerala, India), an engineered wood panels trading and interstate distribution business.

It manages interstate truck bookings, multi-product panel dispatches, A4 portrait Lorry Hire Voucher PDF generation, printing, Android/WhatsApp sharing, 7-point dispatch release checklists, master directories, CSV reporting, and strictly role-gated internal freight margin reconciliation.

---

## 1. Technology Stack

- **Framework**: Next.js 16 (App Router) + TypeScript
- **Styling & UI**: Tailwind CSS v4 + `shadcn/ui` (Radix UI primitives) + Lucide Icons
- **Database & Auth**: Supabase PostgreSQL + Row Level Security (RLS) + Supabase Auth
- **PDF Engine**: `jsPDF` + `jspdf-autotable` with embedded open-source Unicode Roboto TTF fonts (`₹` Indian Rupee support) formatted to exact **A4 Portrait (`210 mm × 297 mm`)** dimensions
- **Mobile & Offline PWA**: Web App Manifest (`src/app/manifest.ts`), Service Worker (`public/sw.js`), continuous local draft auto-save, and automatic background queue sync when connectivity returns
- **Testing**: Vitest automated verification suite (`src/__tests__/neom-fleet.test.ts`)

---

## 2. Key Architectural Guarantees

1. **Strict Customer vs. Internal Financial Isolation**:
   - Customer-facing Lorry Hire Vouchers (`vouchers` table and `src/lib/voucher-pdf.ts`) structurally and at runtime exclude `actual_transport_cost`, `expected_margin`, `manual_adjustment`, `amount_collected`, and `pending_balance`.
   - Internal financial tables (`freight_settlements` and `collections`) are protected by PostgreSQL Row Level Security (`public.can_access_internal_finance()`) so only `Administrator` and `Accounts` roles can view or reconcile internal transport costs and margins.
2. **Immutable Voucher Version History**:
   - Editing an already issued voucher (`Generated`, `Shared`, `Printed`, `Dispatched`) never overwrites the issued voucher silently. Instead, it creates `version + 1`, marks prior versions `is_latest = false`, and preserves every historical version for viewing and downloading.
3. **Truthful Margin & Exception Governance**:
   - Expected margins always initialize at `amount_collected = ₹0` (`Pending`) and are never auto-marked collected.
   - Administrator dispatch release exceptions require a mandatory reason, log to `audit_logs`, mark the gate release `RELEASED`, and **never** falsely mark `chk_collection_settled` or collection status as completed.
4. **Dual Mode (Production Supabase + Isolated Local Demonstration Mode)**:
   - When `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` are configured, the app runs against live Supabase PostgreSQL & Supabase Auth.
   - When credentials are omitted, the app runs in a clearly badged **Local Demonstration Mode** (`localStorage` namespaced under `neom_fleet_demo_db_v1`), completely isolated from production data, pre-loaded with the `NP-2026-0125` verification dataset and instant role switching across all 4 RBAC roles.

---

## 3. Local Development Quick Start

### Prerequisites

- Node.js `>= 20.9.0` (Node 22/24/26 LTS recommended for production)
- `npm`

### Install & Run Locally

```bash
# 1. Install dependencies
npm install

# 2. (Optional) Configure Supabase credentials
cp .env.example .env.local
# Leave .env.local empty or omitted to run in Local Demonstration Mode immediately!

# 3. Start development server
npm run dev
```

Open `http://localhost:3000` in your desktop or Android mobile browser.

### Run Automated Verification Tests & Production Build

```bash
# Run Vitest verification suite (tests NP-2026-0125 PDF privacy, A4 dimensions, and RBAC)
npm test

# Build and verify production bundle
npm run build
npm start
```

---

## 4. Supabase Setup Instructions (Production Mode)

1. Create a new project at [https://supabase.com](https://supabase.com).
2. In the Supabase Dashboard, open **SQL Editor** and run:
   - Step 1: [`supabase/migrations/001_neom_fleet_schema.sql`](./supabase/migrations/001_neom_fleet_schema.sql) — creates all 13 tables (`profiles`, `customers`, `transport_agencies`, `drivers`, `vehicles`, `locations`, `products`, `dispatches`, `dispatch_items`, `freight_settlements`, `collections`, `vouchers`, `audit_logs`), indexes, triggers, helper RPC (`initialize_dispatch_settlement`), and Row Level Security policies.
   - Step 2 (Optional sample data): [`supabase/seed.sql`](./supabase/seed.sql) — populates Kerala master data and sample dispatch `NP-2026-0125`.
3. Under **Authentication → Providers → Email**, enable Email/Password authentication.
4. Copy your **Project URL** and **anon public key** from **Project Settings → API** into `.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

5. Restart `npm run dev`. Create your initial user via the Sign-Up form (selecting role `Administrator`) or promote a user in SQL:

```sql
update public.profiles
set role = 'administrator'
where email = 'admin@neompanels.in';
```

---

## 5. Role-Based Access Control (RBAC) Matrix

| Capability | Administrator | Dispatch Operator | Accounts | Viewer |
| :--- | :---: | :---: | :---: | :---: |
| View Dashboard & Operational KPIs | Yes | Yes | Yes | Yes |
| Create / Edit Dispatches & Duplicate Drafts | Yes | Yes | No | No |
| Generate, Print, Download & WhatsApp-Share Vouchers | Yes | Yes | View/Download | View/Download |
| View Internal Transport Cost & Freight Margin | **Yes** | **Hidden** | **Yes** | **Hidden** |
| Record Margin Collections & Authorized Adjustments | **Yes** | No | **Yes** | No |
| Approve Dispatch Release Checklist Exceptions | **Yes** | No | No | No |
| Manage Master Database | Yes | Yes | Customers/Agencies | Read-Only |
| Export All 8 CSV Reports (incl. Margin Reports) | All 8 | 5 Operational | All 8 | 5 Operational |

---

## 6. Production Deployment Instructions (Vercel)

1. Push this repository to GitHub / GitLab / Bitbucket or deploy directly with the Vercel CLI:

```bash
npx vercel
```

2. In your **Vercel Project Settings → Environment Variables**, add:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
3. Set **Node.js Version** to `22.x` or `26.x` LTS in Vercel Project Settings.
4. Deploy to production:

```bash
npx vercel --prod
```

5. **Android Smartphone PWA Installation**:
   - Open the deployed HTTPS URL in **Google Chrome on Android**.
   - Tap the browser menu (`⋮`) → **Add to Home screen / Install App** to run **NEOM FLEET** full-screen at the Perumbavoor / Kerala loading yard with native PDF sharing and offline draft queueing.
