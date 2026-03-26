import { NextResponse } from "next/server";
import { importService } from "@/lib/import-service";

export async function GET() {
  try {
    const candidates = await importService.discover();
    return NextResponse.json({ candidates });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to discover import candidates." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { key?: string };
    const instance = await importService.importCandidate(String(body.key ?? ""));
    return NextResponse.json({ ok: true, instance }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to import instance." },
      { status: 400 }
    );
  }
}
