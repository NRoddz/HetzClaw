import { NextResponse } from "next/server"
import { instanceRepository } from "@/lib/repository"
import { runtimeService } from "@/lib/runtime-service"

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params
  const instance = instanceRepository.findById(id)

  if (!instance) {
    return NextResponse.json({ error: "Not found" }, { status: 404 })
  }

  const url = new URL(request.url)
  const tailParam = Number.parseInt(url.searchParams.get("tail") ?? "", 10)
  const tail = Number.isFinite(tailParam) && tailParam > 0 ? tailParam : undefined

  try {
    const result = await runtimeService.logs(instance, tail)
    return new NextResponse(result.stderr || result.stdout || "", {
      headers: { "content-type": "text/plain; charset=utf-8" },
    })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to fetch logs." },
      { status: 500 }
    )
  }
}
