import { createHash } from "node:crypto";
import type { Config, Context } from "@netlify/functions";
import { getDatabase } from "@netlify/database";

const db = getDatabase();

const VALID_STAGES = new Set([
  "stage-1", "stage-2", "stage-3", "stage-4",
  "stage-1-1d", "stage-2-1d", "stage-3-1d", "stage-4-1d",
]);
const VALID_RANKS = new Set(["S", "A", "B", "C"]);
const STAGE_NOTE_COUNTS: Record<string, number> = {
  "stage-1": 75,
  "stage-2": 127,
  "stage-3": 170,
  "stage-4": 76,
  "stage-1-1d": 75,
  "stage-2-1d": 127,
  "stage-3-1d": 170,
  "stage-4-1d": 76,
};

const PROFANITY_LIST = [
  "fuck", "shit", "bitch", "asshole", "cunt", "dick", "pussy", "whore", "slut", "nigger", "faggot",
  "操你", "幹你", "靠北", "他媽", "他妈", "媽的", "妈的", "傻逼", "傻b", "垃圾", "白痴", "白癡",
  "智障", "去死", "死全家", "屌你", "撚", "柒", "鳩", "屄", "閪", "扑街", "仆街", "咸家鏟", "冚家剷",
];

interface LeaderboardRow {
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

function formatRow(row: LeaderboardRow) {
  return {
    id: row.id,
    stageId: row.stage_id,
    playerName: row.player_name,
    classCode: row.class_code || "",
    score: Number(row.score),
    accuracy: Number(row.accuracy),
    rank: row.rank,
    maxCombo: Number(row.max_combo),
    speed: Number(row.speed),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function sanitizeText(raw: unknown, maxLen = 16): string {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/[\u0000-\u001F\u007F<>]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

function containsProfanity(text: string): boolean {
  const normalized = text.toLowerCase().replace(/[\s._\-*]/g, "");
  return PROFANITY_LIST.some((word) => normalized.includes(word));
}

function hashIp(ip: string): string {
  const salt = Netlify.env.get("IP_HASH_SALT") ?? "rock-theory-hero-v1";
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 24);
}

function jsonResponse(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}

async function queryTop10(stageId: string) {
  const rows = await db.sql<LeaderboardRow>`
    SELECT id, stage_id, player_name, class_code, score, accuracy, rank, max_combo, speed, created_at, updated_at
    FROM leaderboard_entries
    WHERE stage_id = ${stageId}
    ORDER BY score DESC, accuracy DESC, created_at ASC
    LIMIT 10
  `;

  const [countRow] = await db.sql<{ total: string | number }>`
    SELECT COUNT(*)::int AS total
    FROM leaderboard_entries
    WHERE stage_id = ${stageId}
  `;

  const top10 = rows.map(formatRow);
  const cutoffScore = top10.length >= 10 ? top10[9].score : 0;
  const totalPlayers = Number(countRow?.total ?? top10.length);

  return { top10, cutoffScore, totalPlayers };
}

export default async (req: Request, context: Context): Promise<Response> => {
  try {
    if (req.method === "GET") {
      const url = new URL(req.url);
      const stageId = url.searchParams.get("stageId") ?? "stage-1";

      if (!VALID_STAGES.has(stageId)) {
        return jsonResponse({ error: "無效的關卡編號 (stageId)" }, 400);
      }

      const data = await queryTop10(stageId);
      return jsonResponse({ stageId, ...data });
    }

    if (req.method === "POST") {
      let body: Record<string, unknown>;
      try {
        body = (await req.json()) as Record<string, unknown>;
      } catch {
        return jsonResponse({ error: "請求格式錯誤，需為 JSON" }, 400);
      }

      const stageId = String(body.stageId ?? "");
      if (!VALID_STAGES.has(stageId)) {
        return jsonResponse({ error: "無效的關卡編號" }, 400);
      }

      const speed = Number(body.speed);
      if (speed !== 1 && speed !== 1.25) {
        return jsonResponse({ error: "需使用 Normal 或 Hard 難度挑戰才可登錄排行榜" }, 400);
      }
      const difficultyMult = speed >= 1.25 ? 1.2 : 1;

      const playerName = sanitizeText(body.playerName, 16);
      const classCode = sanitizeText(body.classCode ?? "", 16);

      if (playerName.length < 1 || playerName.length > 16) {
        return jsonResponse({ error: "請輸入 1–16 字元的挑戰者名稱" }, 400);
      }
      if (containsProfanity(playerName) || (classCode && containsProfanity(classCode))) {
        return jsonResponse({ error: "名稱或班別包含不當字詞，請重新輸入" }, 400);
      }

      const score = Number(body.score);
      const accuracy = Number(body.accuracy);
      const maxCombo = Number(body.maxCombo);
      const rank = String(body.rank ?? "");

      if (!Number.isInteger(score) || score < 0) {
        return jsonResponse({ error: "無效的分數數值" }, 400);
      }
      if (!Number.isInteger(accuracy) || accuracy < 0 || accuracy > 100) {
        return jsonResponse({ error: "無效的準確率數值" }, 400);
      }
      if (!Number.isInteger(maxCombo) || maxCombo < 0) {
        return jsonResponse({ error: "無效的最大連擊數" }, 400);
      }
      if (!VALID_RANKS.has(rank)) {
        return jsonResponse({ error: "無效的評級" }, 400);
      }

      // Anti-cheat: verify mathematical score & accuracy bounds from note counts
      const hasCounts =
        body.perfectCount !== undefined &&
        body.goodCount !== undefined &&
        body.missCount !== undefined;

      if (hasCounts) {
        const perfectCount = Number(body.perfectCount);
        const goodCount = Number(body.goodCount);
        const missCount = Number(body.missCount);

        if (
          !Number.isInteger(perfectCount) || perfectCount < 0 ||
          !Number.isInteger(goodCount) || goodCount < 0 ||
          !Number.isInteger(missCount) || missCount < 0
        ) {
          return jsonResponse({ error: "無效的打擊統計數值" }, 400);
        }

        const totalNotes = perfectCount + goodCount + missCount;
        const expectedNotes = STAGE_NOTE_COUNTS[stageId];
        if (totalNotes !== expectedNotes) {
          return jsonResponse({ error: "譜面音符總數與本關卡不符，已拒絕提交" }, 400);
        }
        if (maxCombo > perfectCount + goodCount) {
          return jsonResponse({ error: "連擊數超過有效命中數" }, 400);
        }

        // Max per-note score in gameEngine.js (including Hard 1.2x bonus + up to 30 Finale Drum Roll hits):
        const maxRollBonus = Math.ceil(30 * 120 * difficultyMult);
        const maxPossibleScore = Math.ceil((perfectCount * 1200 + goodCount * 600) * difficultyMult) + maxRollBonus + 20;
        if (score > maxPossibleScore) {
          return jsonResponse({ error: "分數超出本關理論上限，已拒絕提交" }, 400);
        }

        const expectedAccuracy = Math.round(((perfectCount + goodCount * 0.6) / totalNotes) * 100);
        if (Math.abs(accuracy - expectedAccuracy) > 2) {
          return jsonResponse({ error: "準確率與命中統計不符" }, 400);
        }
      } else if (score > Math.ceil((STAGE_NOTE_COUNTS[stageId] * 1200 + 3600) * difficultyMult) + 20) {
        return jsonResponse({ error: "分數超出理論上限" }, 400);
      }

      const playerNameNorm = playerName.toLowerCase();
      const ipHash = hashIp(context.ip || "unknown");

      // Atomic upsert: keep ONLY the player's highest score on the same stage
      const upserted = await db.sql<LeaderboardRow>`
        INSERT INTO leaderboard_entries (
          stage_id, player_name, player_name_norm, class_code,
          score, accuracy, rank, max_combo, speed, client_ip_hash
        )
        VALUES (
          ${stageId}, ${playerName}, ${playerNameNorm}, ${classCode},
          ${score}, ${accuracy}, ${rank}, ${maxCombo}, ${speed}, ${ipHash}
        )
        ON CONFLICT (stage_id, player_name_norm) DO UPDATE SET
          player_name = EXCLUDED.player_name,
          class_code = CASE
            WHEN EXCLUDED.class_code <> '' THEN EXCLUDED.class_code
            ELSE leaderboard_entries.class_code
          END,
          score = EXCLUDED.score,
          accuracy = EXCLUDED.accuracy,
          rank = EXCLUDED.rank,
          max_combo = GREATEST(leaderboard_entries.max_combo, EXCLUDED.max_combo),
          speed = EXCLUDED.speed,
          client_ip_hash = EXCLUDED.client_ip_hash,
          updated_at = NOW()
        WHERE EXCLUDED.score > leaderboard_entries.score
           OR (EXCLUDED.score = leaderboard_entries.score AND EXCLUDED.accuracy > leaderboard_entries.accuracy)
        RETURNING id, stage_id, player_name, class_code, score, accuracy, rank, max_combo, speed, created_at, updated_at
      `;

      const improved = upserted.length > 0;
      let entryRow = upserted[0];

      if (!entryRow) {
        const [existing] = await db.sql<LeaderboardRow>`
          SELECT id, stage_id, player_name, class_code, score, accuracy, rank, max_combo, speed, created_at, updated_at
          FROM leaderboard_entries
          WHERE stage_id = ${stageId} AND player_name_norm = ${playerNameNorm}
          LIMIT 1
        `;
        entryRow = existing;
      }

      const { top10, cutoffScore, totalPlayers } = await queryTop10(stageId);
      const placementIdx = top10.findIndex(
        (item) => item.playerName.toLowerCase() === playerNameNorm
      );
      const placement = placementIdx >= 0 ? placementIdx + 1 : null;
      const qualified = placement !== null;

      return jsonResponse(
        {
          qualified,
          improved,
          placement,
          entry: entryRow ? formatRow(entryRow) : null,
          top10,
          cutoffScore,
          totalPlayers,
          message: improved
            ? qualified
              ? `恭喜！成功登錄頭十名英雄榜第 ${placement} 名！`
              : "已記錄你的成績，繼續加油挑戰前十名！"
            : "你在此關卡已有更高的紀錄，系統已為你保留最高分！",
        },
        improved ? 201 : 200
      );
    }

    return jsonResponse({ error: "Method not allowed" }, 405);
  } catch (err) {
    console.error("[leaderboard] error:", err);
    return jsonResponse({ error: "排行榜伺服器暫時發生錯誤，請稍後再試" }, 500);
  }
};

export const config: Config = {
  path: "/api/leaderboard",
  method: ["GET", "POST"],
  rateLimit: {
    action: "rate_limit",
    aggregateBy: "ip",
    windowSize: 60,
    windowLimit: 60,
  },
};
