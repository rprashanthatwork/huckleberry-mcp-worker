import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import { Huckleberry, dbl } from "../huckleberry";
import { intervalId } from "../firestore";
import { isoToTimestamp, timestampToLocalIso } from "../tz";
import { ok } from "./util";

const MODES = [
  "bath",
  "brushTeeth",
  "indoorPlay",
  "outdoorPlay",
  "screenTime",
  "skinToSkin",
  "storyTime",
  "tummyTime",
] as const;

const LAST_FIELD: Record<string, string> = {
  bath: "lastBath",
  brushTeeth: "lastBrushTeeth",
  indoorPlay: "lastIndoorPlay",
  outdoorPlay: "lastOutdoorPlay",
  screenTime: "lastScreenTime",
  skinToSkin: "lastSkinToSkin",
  storyTime: "lastStoryTime",
  tummyTime: "lastTummyTime",
};

export function registerActivityTools(server: McpServer, hb: Huckleberry) {
  server.registerTool(
    "log_activity",
    {
      description:
        "Log an activity (bath, tummyTime, storyTime, etc.) under Activity. Supports retroactive logging via timestamp.",
      inputSchema: z.object({
        child_uid: z.string(),
        mode: z.enum(MODES),
        duration_minutes: z.number().nonnegative().optional(),
        notes: z.string().optional(),
        timestamp: z.string().optional().describe("ISO datetime; defaults to now"),
      }),
    },
    async ({ child_uid, mode, duration_minutes, notes, timestamp }) => {
      await hb.validateChild(child_uid);
      const start = timestamp ? isoToTimestamp(timestamp, hb.tz) : hb.nowSec();
      const id = intervalId(start * 1000);
      const data: Record<string, unknown> = {
        mode,
        start: dbl(start),
        offset: hb.offset(),
        lastUpdated: dbl(hb.nowSec()),
      };
      if (duration_minutes !== undefined) {
        data.duration = dbl(duration_minutes * 60);
        data.end_offset = hb.offset();
      }
      if (notes) data.notes = notes;
      await hb.db.setDoc(`activities/${child_uid}/intervals/${id}`, data);
      const last: Record<string, unknown> = {
        start: dbl(start),
        offset: hb.offset(),
      };
      if (duration_minutes !== undefined) {
        last.duration = dbl(duration_minutes * 60);
        last.end_offset = hb.offset();
      }
      await hb.db.updateDoc(`activities/${child_uid}`, {
        [`prefs.${LAST_FIELD[mode]}`]: last,
        "prefs.timestamp": { seconds: dbl(start) },
        "prefs.local_timestamp": dbl(start),
      });
      return ok({
        success: true,
        message: `Logged activity (${mode}) for child ${child_uid}`,
        mode,
        timestamp: timestampToLocalIso(start, hb.tz),
        interval_id: id,
      });
    },
  );
}
