// Louder Growth System — sends phone notifications.
// Supabase → Edge Functions → Deploy a new function → Via Editor → name: lgs-push → paste this file → Deploy.
// Then in the function's Details turn OFF "Enforce JWT verification" (the database calls it with its own secret token).
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2.119.0";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const cfg = async (k: string): Promise<string | null> => (await sb.rpc("push_cfg", { p_k: k })).data ?? null;

Deno.serve(async (req) => {
  const token = req.headers.get("x-cron-token");
  if (!token || token !== (await cfg("cron_token"))) return new Response("forbidden", { status: 403 });

  let pub = await cfg("vapid_public"), priv = await cfg("vapid_private");
  if (!pub || !priv) {
    const k = webpush.generateVAPIDKeys();
    await sb.rpc("push_set", { p_k: "vapid_public", p_v: k.publicKey });
    await sb.rpc("push_set", { p_k: "vapid_private", p_v: k.privateKey });
    pub = await cfg("vapid_public"); priv = await cfg("vapid_private");
  }
  webpush.setVapidDetails("https://ronlouder.github.io/louder-growth-system/", pub!, priv!);

  const { data: rows, error } = await sb.rpc("push_queue", { p_limit: 200 });
  if (error) return new Response(error.message, { status: 500 });
  const done = new Set<number>(); let sent = 0, gone = 0, failed = 0;
  for (const r of rows ?? []) {
    try {
      await webpush.sendNotification(
        { endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } },
        JSON.stringify({ id: r.id, title: r.title, body: r.body ?? "", link: r.link ?? "#" }),
        { TTL: 3600, urgency: "high" });
      done.add(r.id); sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) { await sb.rpc("push_drop", { p_endpoint: r.endpoint }); done.add(r.id); gone++; } else failed++;
    }
  }
  if (done.size) await sb.rpc("push_mark", { p_ids: [...done] });
  return Response.json({ sent, gone, failed });
});
