import { timingSafeEqual } from "node:crypto";
import { revalidateTag } from "next/cache";
import { NextRequest, NextResponse } from "next/server";

/**
 * On-demand cache invalidation webhook for the Next Data Cache.
 *
 * Wire this into the publishing flow (ArchForge backend emits a webhook on
 * article create/update/delete):
 *
 *   POST /api/revalidate
 *   Authorization: Bearer <REVALIDATE_SECRET>   (or X-Revalidate-Secret: <REVALIDATE_SECRET>)
 *   { "tags": ["articles", "categories"] }
 *
 * Security: requires REVALIDATE_SECRET to be configured AND to match via
 * constant-time comparison. Query-string secrets are intentionally not
 * accepted so credentials never leak into access logs or referrers.
 */
function extractSecret(request: NextRequest): string | null {
  const auth = request.headers.get("authorization");
  if (auth) {
    const match = /^Bearer\s+(.+)$/i.exec(auth.trim());
    if (match?.[1]) {
      return match[1].trim();
    }
  }
  const headerSecret = request.headers.get("x-revalidate-secret")?.trim();
  return headerSecret || null;
}

function constantTimeMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) {
    return false;
  }
  return timingSafeEqual(a, b);
}

export async function POST(request: NextRequest) {
  const expected = process.env.REVALIDATE_SECRET;
  const secret = extractSecret(request);
  if (!expected || !secret || !constantTimeMatch(secret, expected)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as { tags?: unknown };
  const tags = Array.isArray(body.tags)
    ? body.tags.filter((t): t is string => typeof t === "string")
    : [];
  if (tags.length === 0) {
    return NextResponse.json({ error: "`tags` (string[]) is required" }, { status: 400 });
  }

  for (const tag of tags) {
    // "max" = drop from every cache profile (stale-while-revalidate included);
    // the next request refetches from server-web.
    revalidateTag(tag, "max");
  }
  return NextResponse.json({ revalidated: true, tags, now: Date.now() });
}
