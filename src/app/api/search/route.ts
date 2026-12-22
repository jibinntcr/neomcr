import { NextRequest, NextResponse } from "next/server";
import {
  ensureFleetDatabaseSchema,
  getSql,
  isNeonConfigured,
} from "@/lib/db/neon";

/**
 * Server-Side Hybrid Search Engine Endpoint (PostgreSQL Weighted Full-Text tsvector + pg_trgm Fuzzy Trigram Similarity)
 * Combines BM25-like ts_rank_cd with Levenshtein/Trigram word_similarity and normalized vehicle plate lookup.
 */
export async function GET(request: NextRequest) {
  if (!isNeonConfigured()) {
    return NextResponse.json({ configured: false, hits: [] });
  }

  const t0 = Date.now();
  try {
    await ensureFleetDatabaseSchema();
    const sql = getSql();

    const q = (request.nextUrl.searchParams.get("q") || "").trim();
    const status = request.nextUrl.searchParams.get("status") || "ALL";
    const dateFrom = request.nextUrl.searchParams.get("from") || "";
    const dateTo = request.nextUrl.searchParams.get("to") || "";

    const compactQ = q.replace(/[^A-Za-z0-9]/g, "");
    const tsTerms = q
      .split(/[\s,\-/]+/)
      .map((t) => t.replace(/[^A-Za-z0-9]/g, ""))
      .filter(Boolean)
      .map((t) => `${t}:*`)
      .join(" & ");

    const rows = await sql`
      WITH scored AS (
        SELECT
          v.*,
          (
            CASE WHEN ${tsTerms} <> '' THEN
              ts_rank_cd(
                setweight(to_tsvector('simple', coalesce(v.voucher_number, '') || ' ' || coalesce(v.vehicle_number, '')), 'A') ||
                setweight(to_tsvector('simple', coalesce(v.customer_name, '') || ' ' || coalesce(v.destination, '') || ' ' || coalesce(v.driver_name, '')), 'B') ||
                setweight(to_tsvector('simple', coalesce(v.material_description, '') || ' ' || coalesce(v.loading_location, '') || ' ' || coalesce(v.remarks, '')), 'C'),
                to_tsquery('simple', ${tsTerms || "lorry:*"})
              ) * 4.0
            ELSE 0 END
            +
            word_similarity(
              ${q},
              v.voucher_number || ' ' ||
              regexp_replace(v.vehicle_number, '[^A-Za-z0-9]', '', 'g') || ' ' ||
              v.vehicle_number || ' ' ||
              v.customer_name || ' ' ||
              v.destination || ' ' ||
              v.driver_name || ' ' ||
              v.driver_mobile || ' ' ||
              v.material_description
            ) * 3.0
            +
            CASE
              WHEN ${compactQ} <> '' AND regexp_replace(v.vehicle_number, '[^A-Za-z0-9]', '', 'g') ILIKE ('%' || ${compactQ} || '%')
              THEN 5.0
              ELSE 0
            END
          ) AS search_score
        FROM vouchers v
        WHERE v.is_latest = true
          AND (${status} = 'ALL' OR v.status = ${status})
          AND (${dateFrom} = '' OR v.voucher_date >= ${dateFrom})
          AND (${dateTo} = '' OR v.voucher_date <= ${dateTo})
      )
      SELECT *
      FROM scored
      WHERE ${q} = '' OR search_score > 0.35
      ORDER BY search_score DESC, voucher_date DESC, created_at DESC
      LIMIT 100
    `;

    return NextResponse.json({
      configured: true,
      engine: "PostgreSQL tsvector GIN + pg_trgm Trigram Similarity",
      elapsedMs: Date.now() - t0,
      hits: rows,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Search query failed",
      },
      { status: 500 }
    );
  }
}
