import { executePcToolCall } from "@/lib/pc-executor";
import { getActivePcTasks } from "@/lib/pc-input";

function isLocalSameOrigin(req: Request): boolean {
  const fetchSite = req.headers.get("sec-fetch-site");
  if (fetchSite !== null && fetchSite !== "same-origin" && fetchSite !== "none") {
    return false;
  }

  const host = req.headers.get("host")?.split(":")[0]?.toLowerCase() ?? "";
  return host === "localhost" || host === "127.0.0.1" || host === "[::1]";
}

export async function GET(req: Request) {
  if (!isLocalSameOrigin(req)) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }
  return Response.json({ activeTasks: getActivePcTasks() });
}

export async function POST(req: Request) {
  if (!isLocalSameOrigin(req)) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = (await req.json()) as {
      name?: string;
      args?: Record<string, unknown>;
      confirmed?: boolean;
    };
    const name = String(body?.name ?? "");
    const args = body?.args && typeof body.args === "object" ? body.args : {};
    const result = await executePcToolCall(name, args, Boolean(body?.confirmed));
    return Response.json(result);
  } catch (error) {
    return Response.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      },
      { status: 400 },
    );
  }
}
