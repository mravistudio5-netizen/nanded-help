export async function onRequestGet({ env }) {
  const configured = Boolean(env.DB);
  if (!configured) {
    return Response.json({ ok: false, database: "not_configured" }, { status: 503 });
  }
  try {
    await env.DB.prepare("SELECT 1").first();
    return Response.json({ ok: true, service: "nanded-help-api", database: "connected" });
  } catch {
    return Response.json({ ok: false, database: "connection_failed" }, { status: 503 });
  }
}
