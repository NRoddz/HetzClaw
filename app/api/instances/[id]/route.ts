import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { applyLifecycleAction } from "@/lib/instance-service";
import { reconcileService } from "@/lib/reconcile-service";

export async function GET(_: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const instance = await reconcileService.reconcileById(id);

  if (!instance) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  return NextResponse.json({ instance });
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const contentType = request.headers.get("content-type") ?? "";
  let action = "";
  let confirmName = "";

  if (contentType.includes("application/json")) {
    const body = (await request.json()) as { action?: string; confirmName?: string };
    action = String(body.action ?? "");
    confirmName = String(body.confirmName ?? "");
  } else {
    const formData = await request.formData();
    action = String(formData.get("action") ?? "");
    confirmName = String(formData.get("confirm_name") ?? "");
  }

  if (!["update", "start", "stop", "restart", "redeploy", "delete_runtime", "delete_permanently", "reconcile"].includes(action)) {
    return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
  }

  try {
    const instance = await applyLifecycleAction(
      id,
      action as "update" | "start" | "stop" | "restart" | "redeploy" | "delete_runtime" | "delete_permanently" | "reconcile",
      { confirmName }
    );

    if (contentType.includes("application/json")) {
      return NextResponse.json({
        ok: true,
        redirectTo: action === "delete_permanently" ? "/" : `/instances/${id}`,
        instance: action === "delete_permanently" ? null : instance
      });
    }

    redirect(action === "delete_permanently" ? "/" : `/instances/${id}`);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to apply action." },
      { status: 400 }
    );
  }
}
