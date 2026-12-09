import { timingSafeEqual } from "node:crypto";
import type { Config, Context } from "@netlify/functions";
import { getDatabase } from "@netlify/database";

const db = getDatabase();
const VALID_STAGES = new Set([
  "stage-1", "stage-2", "stage-3", "stage-4",
  "stage-1-1d", "stage-2-1d", "stage-3-1d", "stage-4-1d",
]);

interface AdminLeaderboardRow {
  id: number;
  stage_id: string;
  player_name: string;
  class_code: string;
  score: number;
  accuracy: number;
  rank: string;
  max_combo: number;
  speed: string | number;
  created_at: string;
  updated_at: string;
}

function jsonResponse(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function verifyAdmin(req: Request): { ok: true } | { ok: false; status: number; error: string } {
  const secret = Netlify.env.get("ADMIN_SECRET");
  if (!secret) {
    return {
      ok: false,
      status: 503,
      error: "尚未在 Netlify 環境變數設定 ADMIN_SECRET，無法啟用老師後台。",
    };
  }

  const authHeader = req.headers.get("authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";

  if (!token) {
    return { ok: false, status: 401, error: "請輸入管理員密碼" };
  }

  const expectedBuf = Buffer.from(secret, "utf8");
  const actualBuf = Buffer.from(token, "utf8");

  if (expectedBuf.length !== actualBuf.length || !timingSafeEqual(expectedBuf, actualBuf)) {
    return { ok: false, status: 401, error: "管理員密碼不正確" };
  }

  return { ok: true };
}

function csvEscape(val: unknown): string {
  const str = String(val ?? "");
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function toCsv(rows: AdminLeaderboardRow[]): string {
  const header = [
    "ID",
    "關卡",
    "挑戰者名稱",
    "班別/學號",
    "分數",
    "準確率(%)",
    "等級",
    "最大連擊",
    "速度",
    "建立時間",
    "更新時間",
  ];
  const lines = [header.join(",")];
  for (const r of rows) {
    lines.push(
      [
        r.id,
        r.stage_id,
        r.player_name,
        r.class_code || "",
        r.score,
        r.accuracy,
        r.rank,
        r.max_combo,
        r.speed,
        r.created_at,
        r.updated_at,
      ]
        .map(csvEscape)
        .join(",")
    );
  }
  // UTF-8 BOM ensures Excel opens Traditional Chinese characters cleanly
  return "\uFEFF" + lines.join("\r\n");
}

export default async (req: Request, _context: Context): Promise<Response> => {
  const auth = verifyAdmin(req);
  if (!auth.ok) {
    return jsonResponse({ error: auth.error }, auth.status);
  }

  try {
    const url = new URL(req.url);

    if (req.method === "GET") {
      const stageId = url.searchParams.get("stageId") ?? "all";
      const format = url.searchParams.get("format") ?? "json";

      if (stageId !== "all" && !VALID_STAGES.has(stageId)) {
        return jsonResponse({ error: "無效的關卡篩選參數" }, 400);
      }

      const rows =
        stageId === "all"
          ? await db.sql<AdminLeaderboardRow>`
              SELECT id, stage_id, player_name, class_code, score, accuracy, rank, max_combo, speed, created_at, updated_at
              FROM leaderboard_entries
              ORDER BY stage_id ASC, score DESC, accuracy DESC, created_at ASC
              LIMIT 500
            `
          : await db.sql<AdminLeaderboardRow>`
              SELECT id, stage_id, player_name, class_code, score, accuracy, rank, max_combo, speed, created_at, updated_at
              FROM leaderboard_entries
              WHERE stage_id = ${stageId}
              ORDER BY score DESC, accuracy DESC, created_at ASC
              LIMIT 500
            `;

      if (format === "csv") {
        const csv = toCsv(rows);
        const filename = `rock-theory-leaderboard-${stageId}-${new Date().toISOString().slice(0, 10)}.csv`;
        return new Response(csv, {
          status: 200,
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="${filename}"`,
            "Cache-Control": "no-store",
          },
        });
      }

      return jsonResponse({
        stageId,
        total: rows.length,
        entries: rows.map((r) => ({
          id: r.id,
          stageId: r.stage_id,
          playerName: r.player_name,
          classCode: r.class_code || "",
          score: Number(r.score),
          accuracy: Number(r.accuracy),
          rank: r.rank,
          maxCombo: Number(r.max_combo),
          speed: Number(r.speed),
          createdAt: r.created_at,
          updatedAt: r.updated_at,
        })),
      });
    }

    if (req.method === "DELETE") {
      const id = Number(url.searchParams.get("id"));
      if (!Number.isInteger(id) || id <= 0) {
        return jsonResponse({ error: "請提供有效的紀錄 ID" }, 400);
      }

      const deleted = await db.sql<{ id: number }>`
        DELETE FROM leaderboard_entries
        WHERE id = ${id}
        RETURNING id
      `;

      if (deleted.length === 0) {
        return jsonResponse({ error: "找不到該筆紀錄" }, 404);
      }

      return jsonResponse({ deleted: true, id });
    }

    if (req.method === "POST") {
      let body: Record<string, unknown>;
      try {
        body = (await req.json()) as Record<string, unknown>;
      } catch {
        return jsonResponse({ error: "請求格式錯誤" }, 400);
      }

      if (body.action !== "clear") {
        return jsonResponse({ error: "不支援的操作類型" }, 400);
      }

      const stageId = String(body.stageId ?? "");
      if (stageId !== "all" && !VALID_STAGES.has(stageId)) {
        return jsonResponse({ error: "無效的關卡參數" }, 400);
      }

      const deleted =
        stageId === "all"
          ? await db.sql<{ id: number }>`DELETE FROM leaderboard_entries RETURNING id`
          : await db.sql<{ id: number }>`DELETE FROM leaderboard_entries WHERE stage_id = ${stageId} RETURNING id`;

      return jsonResponse({
        cleared: true,
        stageId,
        deletedCount: deleted.length,
      });
    }

    return jsonResponse({ error: "Method not allowed" }, 405);
  } catch (err) {
    console.error("[admin-leaderboard] error:", err);
    return jsonResponse({ error: "後台操作失敗，請查看 Netlify Function 日誌" }, 500);
  }
};

export const config: Config = {
  path: "/api/admin/leaderboard",
  method: ["GET", "POST", "DELETE"],
  rateLimit: {
    action: "rate_limit",
    aggregateBy: "ip",
    windowSize: 60,
    windowLimit: 60,
  },
};
