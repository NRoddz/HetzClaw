import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { createInstance } from "@/lib/instance-service";
import { reconcileService } from "@/lib/reconcile-service";

export async function GET() {
  return NextResponse.json({ instances: await reconcileService.reconcileAll() });
}

export async function POST(request: Request) {
  const contentType = request.headers.get("content-type") ?? "";

  try {
    if (contentType.includes("application/json")) {
      const body = await request.json();
      const instance = await createInstance(body);
      return NextResponse.json({ instance }, { status: 201 });
    }

    const formData = await request.formData();
    const instance = await createInstance({
      name: String(formData.get("name") ?? ""),
      subdomain: String(formData.get("subdomain") ?? ""),
      notes: String(formData.get("notes") ?? "")
    });

    redirect(`/instances/${instance.id}`);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to create instance." },
      { status: 400 }
    );
  }
}
