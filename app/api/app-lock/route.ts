import { GoogleGenAI } from "@google/genai";
import { NextResponse } from "next/server";
import {
  disableAppLock,
  enableAppLock,
  getRegisteredFaceImage,
  hasRegisteredFace,
  readAppLockConfig,
  registerFaceId,
  removeFaceId,
  setFaceLockEnabled,
  verifyAppLockPin,
} from "@/lib/app-lock";

export async function GET() {
  const config = readAppLockConfig();
  const hasFace = hasRegisteredFace();
  return NextResponse.json({
    enabled: config.enabled,
    hasPin: Boolean(config.pinHash),
    faceEnabled: Boolean(config.faceEnabled && hasFace),
    hasFace,
  });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    action?:
      | "enable"
      | "disable"
      | "verify"
      | "register-face"
      | "enable-face"
      | "disable-face"
      | "remove-face"
      | "verify-face";
    pin?: string;
    faceImage?: string;
  };

  if (body.action === "verify") {
    const ok = verifyAppLockPin(body.pin ?? "");
    return NextResponse.json({ ok });
  }

  if (body.action === "register-face") {
    const res = registerFaceId(body.faceImage ?? "");
    if (!res.ok) {
      return NextResponse.json({ ok: false, error: res.error }, { status: 400 });
    }
    const next = readAppLockConfig();
    return NextResponse.json({
      ok: true,
      enabled: next.enabled,
      hasPin: Boolean(next.pinHash),
      faceEnabled: next.faceEnabled,
      hasFace: hasRegisteredFace(),
    });
  }

  if (body.action === "enable-face" || body.action === "disable-face") {
    const res = setFaceLockEnabled(body.action === "enable-face");
    if (!res.ok) {
      return NextResponse.json({ ok: false, error: res.error }, { status: 400 });
    }
    const next = readAppLockConfig();
    return NextResponse.json({
      ok: true,
      enabled: next.enabled,
      hasPin: Boolean(next.pinHash),
      faceEnabled: next.faceEnabled,
      hasFace: hasRegisteredFace(),
    });
  }

  if (body.action === "remove-face") {
    removeFaceId();
    const next = readAppLockConfig();
    return NextResponse.json({
      ok: true,
      enabled: next.enabled,
      hasPin: Boolean(next.pinHash),
      faceEnabled: next.faceEnabled,
      hasFace: hasRegisteredFace(),
    });
  }

  if (body.action === "verify-face") {
    const config = readAppLockConfig();
    const registered = getRegisteredFaceImage();
    if (!config.enabled || !config.faceEnabled || !registered) {
      return NextResponse.json(
        { ok: false, error: "Face lock is not configured." },
        { status: 400 },
      );
    }

    const candidate = (body.faceImage ?? "")
      .replace(/^data:image\/\w+;base64,/, "")
      .trim();
    if (!candidate) {
      return NextResponse.json(
        { ok: false, error: "Missing camera frame." },
        { status: 400 },
      );
    }

    const apiKey =
      req.headers.get("x-google-api-key")?.trim() ||
      process.env.GEMINI_API_KEY?.trim() ||
      process.env.GOOGLE_API_KEY?.trim();

    if (!apiKey) {
      return NextResponse.json(
        { ok: false, error: "API key required for Face ID verification." },
        { status: 401 },
      );
    }

    try {
      const ai = new GoogleGenAI({ apiKey });
      const res = await ai.models.generateContent({
        model: "gemini-3.5-flash-lite",
        contents: [
          {
            role: "user",
            parts: [
              {
                text: 'Compare these two face photos for device unlock authentication. Image 1 is the registered owner. Image 2 is the live webcam capture. Reply with ONLY valid JSON: {"samePerson": true} if Image 2 clearly shows the exact same person as Image 1, or {"samePerson": false} if it is a different person, no face is clearly visible, or you are unsure.',
              },
              { inlineData: { mimeType: "image/jpeg", data: registered } },
              { inlineData: { mimeType: "image/jpeg", data: candidate } },
            ],
          },
        ],
      });
      const text = res.text?.trim() || "";
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      const parsed = jsonMatch ? (JSON.parse(jsonMatch[0]) as { samePerson?: boolean }) : {};
      return NextResponse.json({ ok: Boolean(parsed.samePerson) });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Face verification failed.";
      return NextResponse.json({ ok: false, error: message }, { status: 500 });
    }
  }

  if (body.action === "disable") {
    disableAppLock();
    const next = readAppLockConfig();
    const hasFace = hasRegisteredFace();
    return NextResponse.json({
      ok: true,
      enabled: next.enabled,
      hasPin: Boolean(next.pinHash),
      faceEnabled: Boolean(next.faceEnabled && hasFace),
      hasFace,
    });
  }

  if (body.action === "enable") {
    const res = enableAppLock(body.pin);
    if (!res.ok) {
      return NextResponse.json({ ok: false, error: res.error }, { status: 400 });
    }
    const next = readAppLockConfig();
    const hasFace = hasRegisteredFace();
    return NextResponse.json({
      ok: true,
      enabled: next.enabled,
      hasPin: Boolean(next.pinHash),
      faceEnabled: Boolean(next.faceEnabled && hasFace),
      hasFace,
    });
  }

  return NextResponse.json({ ok: false, error: "Invalid action" }, { status: 400 });
}
