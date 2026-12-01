import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getDeps } from "@/lib/deps";
import { ingestRoster } from "@/lib/roster/ingest";

const MAX_BYTES = 2 * 1024 * 1024;

function passcodeOk(given: string): boolean {
  const want = process.env.ADMIN_PASSCODE ?? "";
  if (!want) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

const fail = (message: string, status: number) => NextResponse.json({ ok: false, errors: [], warnings: [], message }, { status });

export async function POST(req: Request) {
  let form: FormData;
  try { form = await req.formData(); } catch { return fail("Invalid upload.", 400); }
  if (!passcodeOk(String(form.get("passcode") ?? ""))) return fail("Wrong passcode.", 401);
  const file = form.get("file");
  if (!(file instanceof File)) return fail("Please choose a file.", 400);
  if (file.size > MAX_BYTES) return fail("The file is larger than 2 MB.", 413);
  const deps = await getDeps();
  const result = await ingestRoster(deps, Buffer.from(await file.arrayBuffer()));
  return NextResponse.json(result);
}
