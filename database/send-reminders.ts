// ============================================================
// send-reminders
//
// Paste this into the Supabase dashboard: Edge Functions > Deploy
// a new function > name it exactly  send-reminders
//
// Turn OFF "Verify JWT" for this function — the schedule calls it
// without a user login. It is protected by REMINDER_SECRET instead.
//
// Secrets it needs (Edge Functions > Secrets):
//   VAPID_PRIVATE_KEY   the private JWK from vapid-keys.txt, one line
//   VAPID_SUBJECT       mailto:YOUR-EMAIL-HERE
//   REMINDER_SECRET     the secret from vapid-keys.txt
//
// Repeating Diary entries (step 71, ML433): after sending one of their
// reminders it moves remind_at on to the next, so every date gets its
// reminder even with every phone switched off.
//
// Games (step 77, ML497): it also tells whoever's turn it is in a game
// going on, once a turn. Before step 77 is run, games are left alone.
// ============================================================

import { createClient } from "npm:@supabase/supabase-js@2";
import { buildPushHTTPRequest } from "npm:@pushforge/builder";

const admin = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);

function whenText(it: any) {
  const iso = it.kind === "appointment" ? it.starts_at : it.due_at;
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleString("en-GB", {
    weekday: "short", day: "numeric", month: "short",
    hour: "2-digit", minute: "2-digit", timeZone: "Europe/London",
  });
}

// A repeating entry keeps its next reminders in rpt.reminds, each as
// [when to remind, when it is], worked out by the app in the phone's own
// time so the clocks changing never shifts them.
function remindsOf(it: any): [string, string][] {
  const r = it.rpt;
  return r && r.unit && Array.isArray(r.reminds) ? r.reminds : [];
}
// The date this reminder is for, so it says that date and not the first one.
function forReminder(it: any) {
  const t = new Date(it.remind_at).getTime();
  let hit: [string, string] | null = null;
  for (const x of remindsOf(it)) if (new Date(x[0]).getTime() <= t) hit = x;
  if (!hit) return it;
  return it.kind === "appointment" ? { ...it, starts_at: hit[1] } : { ...it, due_at: hit[1] };
}
// The reminder after this one, if there is one still to come.
function nextReminder(it: any, now: Date): string | null {
  const after = Math.max(new Date(it.remind_at).getTime(), now.getTime());
  for (const x of remindsOf(it)) if (new Date(x[0]).getTime() > after) return x[0];
  return null;
}

// ---------- Games (step 77, ML497) ----------
// Whose turn to tell: a game going on whose turn hasn't been told yet and
// has waited 40 seconds since it moved (a phone with the app open says so
// itself in that time, and marks it told). A game on your own, or the first
// turn of a game you started yourself, is marked told with no message.
const GAME_NAMES: any = { lockkeeper: "Loxx", pounds: "Pounds", cargo: "Cargo", backgammon: "Backgammon" };
function turnsToTell(games: any[], players: any[], now: Date) {
  const out: any[] = [];
  for (const g of games) {
    if (g.status !== "playing" || (g.turn_told ?? 0) >= g.turn_no) continue;
    if (g.updated_at && now.getTime() - new Date(g.updated_at).getTime() < 40 * 1000) continue;
    const ps = players.filter((p: any) => Number(p.game_id) === Number(g.id));
    const who = ps.find((p: any) => Number(p.seat) === Number(g.turn));
    const quiet = ps.length < 2 || !who || (g.turn_no === 1 && who.user_id === g.created_by);
    out.push({
      g,
      who: quiet ? null : who.user_id,
      others: ps.filter((p: any) => !who || p.user_id !== who.user_id).map((p: any) => p.user_id),
    });
  }
  return out;
}
function firstName(p: any) {
  const n = String(p?.display_name ?? "").trim(), mail = String(p?.email ?? "").trim();
  return n && n.toLowerCase() !== mail.toLowerCase() ? n.split(/\s+/)[0] : (mail.split("@")[0] || "Someone");
}
function andList(l: string[]) {
  return l.length < 2 ? (l[0] ?? "") : l.slice(0, -1).join(", ") + " and " + l[l.length - 1];
}
function turnMessage(g: any, others: string[], starter: string) {
  const name = GAME_NAMES[g.kind] ?? "Loxx";
  return {
    title: "Your turn in " + name,
    body: g.turn_no === 1 && starter ? starter + " has started a game with you"
      : others.length ? "Playing with " + andList(others) : "",
    tag: "game" + g.id,
    game: Number(g.id),
    url: "/Contacts/#game=" + g.id,
  };
}

// One message to each of these people's phones and computers; any the
// browser has thrown away are forgotten.
async function pushTo(people: string[], payload: any, topic: string, ttl: number, privateJWK: any, adminContact: string) {
  let sent = 0, failed = 0;
  if (!people.length) return { sent, failed };
  const { data: subs } = await admin
    .from("push_subscriptions").select("*").in("user_id", people);

  for (const sub of subs ?? []) {
    try {
      const { endpoint, headers, body } = await buildPushHTTPRequest({
        privateJWK,
        subscription: { endpoint: sub.endpoint, keys: sub.keys },
        message: {
          payload,
          adminContact,
          options: { ttl, urgency: "high", topic },
        },
      });

      const res = await fetch(endpoint, { method: "POST", headers, body });

      if (res.status === 404 || res.status === 410) {
        // The browser has thrown this subscription away; stop trying it
        await admin.from("push_subscriptions").delete().eq("id", sub.id);
      } else if (res.ok) {
        sent++;
        await admin.from("push_subscriptions")
          .update({ last_ok_at: new Date().toISOString() }).eq("id", sub.id);
      } else {
        failed++;
        console.error("push failed", res.status, await res.text());
      }
    } catch (e) {
      failed++;
      console.error("push threw", e);
    }
  }
  return { sent, failed };
}

// ---------- Reminders ----------
async function sendReminders(now: Date, privateJWK: any, adminContact: string) {
  // Anything due in the last six hours that has not been sent yet.
  // The six-hour window stops a backlog firing after an outage.
  const since = new Date(now.getTime() - 6 * 60 * 60 * 1000).toISOString();

  const { data: due, error } = await admin
    .from("items")
    .select("*")
    .is("done_at", null)
    .is("pushed_at", null)
    .lte("remind_at", now.toISOString())
    .gte("remind_at", since);

  if (error) {
    console.error("items", error);
    return { error: error.message };
  }

  let sent = 0, failed = 0;

  for (const it of due ?? []) {
    // The owner, plus anyone it is shared with
    const { data: shares } = await admin
      .from("item_shares").select("user_id").eq("item_id", it.id);
    const people = [...new Set([it.created_by, ...(shares ?? []).map((s) => s.user_id)])];

    // Who is it about, if anyone
    let about = "";
    if (it.contact_id) {
      const { data: c } = await admin
        .from("contacts")
        .select("first_name,last_name,company,is_organisation")
        .eq("id", it.contact_id).maybeSingle();
      if (c) {
        about = c.is_organisation && c.company
          ? c.company
          : [c.first_name, c.last_name].filter(Boolean).join(" ");
      }
    }

    const payload = {
      title: it.title,
      body: [whenText(forReminder(it)), about].filter(Boolean).join(" · "),
      tag: "item" + it.id,
      itemId: it.id,
      url: "/Contacts/",
    };

    const r = await pushTo(people, payload, "item" + it.id, 6 * 60 * 60, privateJWK, adminContact);
    sent += r.sent; failed += r.failed;

    // Mark it done either way, so a broken device cannot cause a loop.
    // A repeating one moves on to its next reminder instead, which is
    // always later than now, so that cannot loop either.
    const next = nextReminder(it, now);
    await admin.from("items")
      .update(next ? { remind_at: next, pushed_at: null } : { pushed_at: new Date().toISOString() })
      .eq("id", it.id);
  }
  return { items: (due ?? []).length, sent, failed };
}

// ---------- Game turns ----------
async function sendTurns(now: Date, privateJWK: any, adminContact: string) {
  // Before step 77 there is no turn_told: this fails, and games are left alone.
  const { data: games, error } = await admin
    .from("games")
    .select("id,kind,status,turn,turn_no,turn_told,created_by,updated_at")
    .eq("status", "playing");
  if (error) {
    console.error("games", error.message);
    return { turns: 0, turnsSent: 0 };
  }
  const waiting = (games ?? []).filter((g) => (g.turn_told ?? 0) < g.turn_no);
  if (!waiting.length) return { turns: 0, turnsSent: 0 };

  const { data: players } = await admin
    .from("game_players").select("game_id,user_id,seat").in("game_id", waiting.map((g) => g.id));
  const list = turnsToTell(waiting, players ?? [], now);
  if (!list.length) return { turns: 0, turnsSent: 0 };

  const ids = [...new Set((players ?? []).map((p) => p.user_id))];
  const { data: people } = await admin.from("profiles").select("id,display_name,email").in("id", ids);
  const nameOf = (id: string) => firstName((people ?? []).find((p) => p.id === id));

  let turnsSent = 0;
  for (const t of list) {
    if (t.who) {
      const msg = turnMessage(t.g, t.others.map(nameOf), t.g.created_by === t.who ? "" : nameOf(t.g.created_by));
      const r = await pushTo([t.who], msg, "game" + t.g.id, 60 * 60, privateJWK, adminContact);
      turnsSent += r.sent;
    }
    // Told either way, so a phone switched off cannot cause a loop; and only
    // this turn, in case the game has moved on since.
    await admin.from("games").update({ turn_told: t.g.turn_no }).eq("id", t.g.id).eq("turn_no", t.g.turn_no);
  }
  return { turns: list.length, turnsSent };
}

Deno.serve(async (req) => {
  // Only our own schedule may trigger this
  if (req.headers.get("x-reminder-secret") !== Deno.env.get("REMINDER_SECRET")) {
    return new Response("no", { status: 401 });
  }

  const privateJWK = JSON.parse(Deno.env.get("VAPID_PRIVATE_KEY")!);
  const adminContact = Deno.env.get("VAPID_SUBJECT") ?? "mailto:admin@example.com";
  const now = new Date();

  const r = await sendReminders(now, privateJWK, adminContact);
  if ("error" in r) {
    return new Response(JSON.stringify({ error: r.error }), { status: 500 });
  }
  // Games after reminders, and a fault with games cannot stop them.
  let t: any = { turns: 0, turnsSent: 0 };
  try {
    t = await sendTurns(now, privateJWK, adminContact);
  } catch (e) {
    console.error("turns threw", e);
  }

  return new Response(JSON.stringify({ ...r, ...t }), {
    headers: { "Content-Type": "application/json" },
  });
});
