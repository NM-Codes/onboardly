import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../src/worker/index";
import { createTemplate, getTemplate } from "../../src/worker/db/template";
import { sendStudentLink, type StudentLinkMail } from "../../src/worker/email";
import { BASE, loginAs } from "./auth-helper";

const FROM = "onboarding@mail.example.com";
const send = vi.fn();
const testEnv = () => ({ ...env, EMAIL: { send }, EMAIL_FROM: FROM }) as unknown as typeof env;
const logRows = async (ws?: number) =>
  (await env.DB.prepare(`SELECT COUNT(*) n, COALESCE(SUM(ok),0) ok FROM email_log ${ws ? "WHERE workspace_id = " + ws : ""}`).first<{ n: number; ok: number }>())!;

async function demoWorkspace(): Promise<number> {
  const r = await env.DB.prepare("INSERT INTO workspaces (kind, name) VALUES ('demo', 'Demo') RETURNING id").first<{ id: number }>();
  return r!.id;
}

/** D1 wrapper whose prepare() throws for statements matching `pattern` (default: any email_log statement). */
const brokenDb = (pattern = /email_log/): D1Database =>
  new Proxy(env.DB, {
    get(target, prop) {
      if (prop === "prepare")
        return (sql: string) => {
          if (pattern.test(sql)) throw new Error("db down");
          return target.prepare(sql);
        };
      const v = Reflect.get(target, prop) as unknown;
      return typeof v === "function" ? v.bind(target) : v;
    },
  });

const mail = (over: Partial<StudentLinkMail> = {}): StudentLinkMail => ({
  workspaceId: 1, kind: "owner", to: "maja@example.com", studentName: "Maja Lindqvist",
  companyName: "Acme AB", link: `${BASE}/s/abc`, ...over,
});

beforeEach(async () => {
  send.mockReset();
  send.mockResolvedValue({ messageId: "m1" });
  await env.DB.prepare("DELETE FROM email_log").run();
});

describe("sendStudentLink", () => {
  it("sends with fixed subject, first name, link in text and html", async () => {
    const r = await sendStudentLink(testEnv(), env.DB, mail());
    expect(r).toEqual({ status: "sent" });
    const msg = send.mock.calls[0]![0];
    expect(msg.to).toBe("maja@example.com");
    expect(msg.from).toEqual({ email: FROM, name: "Onboardly" });
    expect(msg.subject).toBe("Your onboarding at Acme AB");
    expect(msg.text).toContain("Hi Maja,");
    expect(msg.text).toContain(`${BASE}/s/abc`);
    expect(msg.text).toContain("You don't need an account. Please keep the link to yourself.");
    expect(msg.html).toContain("Hi Maja,");
    expect(msg.html).toContain(`href="${BASE}/s/abc"`);
    expect(await logRows()).toEqual({ n: 1, ok: 1 });
  });

  it("HTML escapes the student and company name", async () => {
    await sendStudentLink(testEnv(), env.DB, mail({ studentName: "<img src=x onerror=1>", companyName: `A "&" <b>Co</b>` }));
    const msg = send.mock.calls[0]![0];
    expect(msg.html).not.toContain("<img");
    expect(msg.html).not.toContain("<b>");
    expect(msg.html).toContain("&lt;img");
    expect(msg.html).toContain("A &quot;&amp;&quot; &lt;b&gt;Co&lt;/b&gt;");
  });

  it("limits the length of names", async () => {
    await sendStudentLink(testEnv(), env.DB, mail({ companyName: "C".repeat(500) }));
    expect(send.mock.calls[0]![0].subject.length).toBeLessThanOrEqual("Your onboarding at ".length + 80);
  });

  it("strips CR/LF from the subject (no header injection)", async () => {
    await sendStudentLink(testEnv(), env.DB, mail({ companyName: "Acme\r\nBcc: victim@x.com" }));
    const { subject } = send.mock.calls[0]![0];
    expect(subject).not.toMatch(/[\r\n]/);
    expect(subject).toBe("Your onboarding at Acme  Bcc: victim@x.com");
  });

  it("DB failure in the email path → not_allowed, never throws", async () => {
    expect(await sendStudentLink(testEnv(), brokenDb(), mail())).toEqual({ status: "not_sent", reason: "not_allowed" });
    expect(send).not.toHaveBeenCalled();
  });

  it("failing log update after a successful send still reports sent", async () => {
    expect(await sendStudentLink(testEnv(), brokenDb(/UPDATE email_log/), mail())).toEqual({ status: "sent" });
  });

  it("send timeout → not_allowed, row stays ok=0", async () => {
    send.mockReturnValue(new Promise(() => {}));
    expect(await sendStudentLink(testEnv(), env.DB, mail(), new Date(), 20)).toEqual({ status: "not_sent", reason: "not_allowed" });
    expect(await logRows()).toEqual({ n: 1, ok: 0 });
  });

  it("no EMAIL_FROM → not_configured, nothing logged", async () => {
    const r = await sendStudentLink({ ...testEnv(), EMAIL_FROM: "" }, env.DB, mail());
    expect(r).toEqual({ status: "not_sent", reason: "not_configured" });
    const r2 = await sendStudentLink({ ...testEnv(), EMAIL: undefined }, env.DB, mail());
    expect(r2).toEqual({ status: "not_sent", reason: "not_configured" });
    expect(send).not.toHaveBeenCalled();
    expect((await logRows()).n).toBe(0);
  });

  it("malformed address → not_allowed, not logged", async () => {
    for (const to of ["nope", "a@b.se?cc=x@y.se", "a b@c.se"]) {
      expect(await sendStudentLink(testEnv(), env.DB, mail({ to }))).toEqual({ status: "not_sent", reason: "not_allowed" });
    }
    expect(send).not.toHaveBeenCalled();
    expect((await logRows()).n).toBe(0);
  });

  it("binding throws → not_allowed and logged", async () => {
    send.mockRejectedValue(Object.assign(new Error("nope"), { code: "E_RECIPIENT_NOT_ALLOWED" }));
    const r = await sendStudentLink(testEnv(), env.DB, mail());
    expect(r).toEqual({ status: "not_sent", reason: "not_allowed" });
    expect(await logRows()).toEqual({ n: 1, ok: 0 });
  });

  it("4th attempt in a demo → limit_reached (failed attempts count)", async () => {
    const ws = await demoWorkspace();
    send.mockRejectedValueOnce(new Error("x"));
    for (let i = 0; i < 3; i++) await sendStudentLink(testEnv(), env.DB, mail({ workspaceId: ws, kind: "demo" }));
    expect(await sendStudentLink(testEnv(), env.DB, mail({ workspaceId: ws, kind: "demo" }))).toEqual({ status: "not_sent", reason: "limit_reached" });
    expect(send).toHaveBeenCalledTimes(3);
    expect((await logRows(ws)).n).toBe(3);
  });

  it("owner workspace not limited by the demo cap (4th send in owner workspace is sent)", async () => {
    for (let i = 0; i < 3; i++) await sendStudentLink(testEnv(), env.DB, mail());
    expect(await sendStudentLink(testEnv(), env.DB, mail())).toEqual({ status: "sent" });
  });

  it("51st attempt in 24h → limit_reached, older attempts do not count", async () => {
    const now = new Date("2026-12-03T12:00:00Z");
    const old = new Date(now.getTime() - 25 * 3600_000).toISOString();
    const recent = new Date(now.getTime() - 3600_000).toISOString();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO email_log (workspace_id, at, ok) VALUES (1, ?, 1)").bind(old),
      ...Array.from({ length: 49 }, () => env.DB.prepare("INSERT INTO email_log (workspace_id, at, ok) VALUES (1, ?, 1)").bind(recent)),
    ]);
    expect(await sendStudentLink(testEnv(), env.DB, mail(), now)).toEqual({ status: "sent" }); // 50th
    expect(await sendStudentLink(testEnv(), env.DB, mail(), now)).toEqual({ status: "not_sent", reason: "limit_reached" });
  });

  it("parallel sends do not exceed the demo cap", async () => {
    const ws = await demoWorkspace();
    const results = await Promise.all(Array.from({ length: 10 }, () => sendStudentLink(testEnv(), env.DB, mail({ workspaceId: ws, kind: "demo" }))));
    expect(results.filter((r) => r.status === "sent")).toHaveLength(3);
    expect(send).toHaveBeenCalledTimes(3);
    expect((await logRows(ws)).n).toBe(3);
  });
});

describe("admin routes include email status", () => {
  const body = (over: object = {}) => ({
    studentName: "Maja Lindqvist", studentEmail: "maja@example.com", startDate: "2026-01-12", endDate: "2026-03-20",
    project: "p", learningGoals: "g", studentInfo: "i", school: "s", programme: "p", ...over,
  });
  const call = (auth: Record<string, string>, path: string, b?: unknown) =>
    app.request(`${BASE}/api/admin${path}`, { method: "POST", headers: auth, body: b === undefined ? undefined : JSON.stringify(b) }, testEnv());

  it("create and regenerate include email status", async () => {
    const auth = await loginAs(1);
    const res = await call(auth, "/placements", body());
    expect(res.status).toBe(201);
    const created = (await res.json()) as { placement: { id: number }; link: string; email?: unknown };
    expect(created.email).toEqual({ status: "sent" });
    expect(send.mock.calls[0]![0].text).toContain(created.link);

    const re = (await (await call(auth, `/placements/${created.placement.id}/regenerate-link`)).json()) as { link: string; email?: unknown };
    expect(re.email).toEqual({ status: "sent" });
    expect(re.link).not.toBe(created.link);
    expect(send.mock.calls[1]![0].text).toContain(re.link);
  });

  it("create and regenerate still return the link when the email path's DB fails", async () => {
    const auth = await loginAs(1);
    const bad = { ...testEnv(), DB: brokenDb() } as unknown as typeof env;
    const callBad = (path: string, b?: unknown) =>
      app.request(`${BASE}/api/admin${path}`, { method: "POST", headers: auth, body: b === undefined ? undefined : JSON.stringify(b) }, bad);
    const res = await callBad("/placements", body());
    expect(res.status).toBe(201);
    const created = (await res.json()) as { placement: { id: number }; link: string; email: unknown };
    expect(created.link).toContain("/s/");
    expect(created.email).toEqual({ status: "not_sent", reason: "not_allowed" });
    const re = await callBad(`/placements/${created.placement.id}/regenerate-link`);
    expect(re.status).toBe(200);
    expect(((await re.json()) as { link: string }).link).toContain("/s/");
  });

  it("no email on student → response has no email field, nothing logged", async () => {
    const auth = await loginAs(1);
    const res = await call(auth, "/placements", body({ studentEmail: "" }));
    expect(res.status).toBe(201);
    const j = (await res.json()) as Record<string, unknown>;
    expect("email" in j).toBe(false);
    expect(send).not.toHaveBeenCalled();
    expect((await logRows()).n).toBe(0);
  });

  it("demo workspace create is limited to 3 attempts", async () => {
    const ws = await demoWorkspace();
    await createTemplate(env.DB, ws, await getTemplate(env.DB, 1));
    const auth = await loginAs(ws);
    const statuses: unknown[] = [];
    for (let i = 0; i < 4; i++) statuses.push(((await (await call(auth, "/placements", body())).json()) as { email: unknown }).email);
    expect(statuses[3]).toEqual({ status: "not_sent", reason: "limit_reached" });
    expect(statuses[2]).toEqual({ status: "sent" });
  });
});
