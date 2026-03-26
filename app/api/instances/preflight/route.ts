import { NextResponse } from "next/server";
import { auditEventRepository } from "@/lib/repository";
import { runPreflight } from "@/lib/preflight-service";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const result = await runPreflight(body);
    if (!result.ok) {
      auditEventRepository.create({
        eventType: "preflight_create",
        actor: "system",
        result: "failed",
        detailsJson: JSON.stringify(result)
      });
    }
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  } catch (error) {
    auditEventRepository.create({
      eventType: "preflight_create",
      actor: "system",
      result: "failed",
      detailsJson: JSON.stringify({ error: error instanceof Error ? error.message : "Preflight failed." })
    });
    return NextResponse.json(
      { ok: false, checks: [], error: error instanceof Error ? error.message : "Preflight failed." },
      { status: 400 }
    );
  }
}
