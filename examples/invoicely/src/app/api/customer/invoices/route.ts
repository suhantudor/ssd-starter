// Example stub for INV-CUS-001.
export async function GET() {
  return Response.json({ success: true, data: [] });
}

export async function POST() {
  return Response.json({ success: false, error: { code: "ERR_INV_INVALID_INVOICE", message: "Add at least one line." } }, { status: 400 });
}
