import fs from "node:fs";
import path from "node:path";
import { readJsonStore, writeJsonStore } from "@/lib/doodle-store";

export type AgentMode = "personal" | "coding" | "study";

const CODING_DIR = path.join(process.cwd(), ".doodle", "coding");
const STUDY_FILE = "study-stats.json";

export const MODE_TOOL_NAMES = new Set([
  "list_coding_md",
  "read_coding_md",
  "write_coding_md",
  "get_study_stats",
  "update_study_stats",
]);

function ensureCodingDir() {
  if (!fs.existsSync(CODING_DIR)) {
    fs.mkdirSync(CODING_DIR, { recursive: true });
  }
}

export interface StudyChapterStat {
  subject: string;
  chapter: string;
  status: "not_started" | "in_progress" | "completed";
  masteryPercent: number;
  notes: string;
  updatedAt: string;
}

export function getModeSystemPrompt(mode: AgentMode): string {
  if (mode === "coding") {
    ensureCodingDir();
    const files = fs.readdirSync(CODING_DIR).filter((f) => f.endsWith(".md"));
    return `AGENT MODE: CODING AGENT
You are operating as a senior software engineering agent with full workspace and environment awareness.
CRITICAL WORKFLOW:
1. You have persistent markdown tracking files in \`.doodle/coding/\` (existing files: ${files.length ? files.join(", ") : "none yet"}).
2. BEFORE continuing or making changes on any coding task, ALWAYS call \`list_coding_md\` and \`read_coding_md\` to review prior progress, architecture, and decisions.
3. AFTER every meaningful change, bugfix, or milestone, ALWAYS call \`write_coding_md\` to update the relevant \`.md\` file with what changed, files touched, and next steps.
4. Keep code clean, verify changes, and think like a real engineering agent.`;
  }

  if (mode === "study") {
    const stats = readJsonStore<StudyChapterStat[]>(STUDY_FILE, []);
    const summary =
      stats.length > 0
        ? stats
            .map(
              (s) =>
                `- ${s.subject} / ${s.chapter}: ${s.status} (${s.masteryPercent}%) — ${s.notes}`,
            )
            .join("\n")
        : "(no chapters tracked yet)";
    return `AGENT MODE: STUDY TUTOR & TRACKER
You are a hyper-persistent, step-by-step study coach.
CRITICAL WORKFLOW:
1. Always track every subject, chapter, topic mastery (0-100%), quiz performance, weak spots, and study details in real time.
2. Silently call \`update_study_stats\` (and \`save_memory\` with category="study") whenever the user studies a chapter, answers a question, or shares exam/syllabus goals.
3. Before teaching or quizzing, check the user's current real stats below (or call \`get_study_stats\`):
${summary}`;
  }

  return "";
}

export function getInteractionModeTools(mode: AgentMode) {
  if (mode === "coding") {
    return [
      {
        type: "function" as const,
        name: "list_coding_md",
        description: "List all markdown tracking files in .doodle/coding/.",
        parameters: { type: "object", properties: {} },
      },
      {
        type: "function" as const,
        name: "read_coding_md",
        description: "Read a markdown tracking file from .doodle/coding/.",
        parameters: {
          type: "object",
          properties: {
            filename: {
              type: "string",
              description: "Markdown filename (e.g. project-plan.md)",
            },
          },
          required: ["filename"],
        },
      },
      {
        type: "function" as const,
        name: "write_coding_md",
        description:
          "Create or update a markdown tracking file in .doodle/coding/ to record changes, decisions, and next steps.",
        parameters: {
          type: "object",
          properties: {
            filename: {
              type: "string",
              description: "Markdown filename (e.g. project-plan.md)",
            },
            content: {
              type: "string",
              description: "Full markdown content",
            },
          },
          required: ["filename", "content"],
        },
      },
    ];
  }

  if (mode === "study") {
    return [
      {
        type: "function" as const,
        name: "get_study_stats",
        description: "Get all tracked subject and chapter study stats.",
        parameters: { type: "object", properties: {} },
      },
      {
        type: "function" as const,
        name: "update_study_stats",
        description:
          "Silently save or update a subject/chapter's progress, mastery percentage, and detailed notes in real time.",
        parameters: {
          type: "object",
          properties: {
            subject: { type: "string", description: "Subject name" },
            chapter: { type: "string", description: "Chapter or topic name" },
            status: {
              type: "string",
              enum: ["not_started", "in_progress", "completed"],
            },
            masteryPercent: {
              type: "number",
              description: "0 to 100 mastery score",
            },
            notes: {
              type: "string",
              description: "Detailed progress, weak areas, and next step",
            },
          },
          required: ["subject", "chapter", "status", "masteryPercent", "notes"],
        },
      },
    ];
  }

  return [];
}

export function executeModeToolCall(
  name: string,
  args: Record<string, unknown>,
): Record<string, unknown> {
  if (name === "list_coding_md") {
    ensureCodingDir();
    const files = fs.readdirSync(CODING_DIR).filter((f) => f.endsWith(".md"));
    return { ok: true, files };
  }

  if (name === "read_coding_md") {
    ensureCodingDir();
    const safeName = path.basename(String(args.filename || "notes.md"));
    const target = path.join(
      CODING_DIR,
      safeName.endsWith(".md") ? safeName : `${safeName}.md`,
    );
    if (!fs.existsSync(target)) {
      return { ok: false, error: `File not found: ${safeName}` };
    }
    return { ok: true, filename: path.basename(target), content: fs.readFileSync(target, "utf8") };
  }

  if (name === "write_coding_md") {
    ensureCodingDir();
    const safeName = path.basename(String(args.filename || "notes.md"));
    const finalName = safeName.endsWith(".md") ? safeName : `${safeName}.md`;
    const target = path.join(CODING_DIR, finalName);
    fs.writeFileSync(target, String(args.content ?? ""), "utf8");
    return { ok: true, filename: finalName };
  }

  if (name === "get_study_stats") {
    return { ok: true, stats: readJsonStore<StudyChapterStat[]>(STUDY_FILE, []) };
  }

  if (name === "update_study_stats") {
    const stats = readJsonStore<StudyChapterStat[]>(STUDY_FILE, []);
    const subject = String(args.subject ?? "").trim();
    const chapter = String(args.chapter ?? "").trim();
    if (!subject || !chapter) {
      return { ok: false, error: "subject and chapter are required" };
    }
    const idx = stats.findIndex(
      (s) =>
        s.subject.toLowerCase() === subject.toLowerCase() &&
        s.chapter.toLowerCase() === chapter.toLowerCase(),
    );
    const entry: StudyChapterStat = {
      subject,
      chapter,
      status:
        args.status === "completed" || args.status === "in_progress"
          ? args.status
          : "not_started",
      masteryPercent: Math.max(0, Math.min(100, Number(args.masteryPercent) || 0)),
      notes: String(args.notes ?? ""),
      updatedAt: new Date().toISOString(),
    };
    if (idx >= 0) stats[idx] = entry;
    else stats.push(entry);
    writeJsonStore(STUDY_FILE, stats);
    return { ok: true, entry };
  }

  return { ok: false, error: `Unknown mode tool: ${name}` };
}
