import { useId, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { Button } from "@/components/motion/button/base";
import { Input } from "@/components/motion/input";
import { ApiError, login, startDemo } from "../api";
import { Footer } from "../components/Footer";
import { Logos } from "../components/Logos";
import { useDocumentTitle } from "../lib/useDocumentTitle";

const DEMO_TIP = "Tip: in the demo, press See the student view to see what interns see.";

const MESSAGES: Record<string, string> = {
  invalid_login: "Wrong username or password.",
  too_many_attempts: "Too many attempts. Try again in 15 minutes.",
  demo_rate_limited: "Too many demos started from your network. Try again in an hour.",
  demo_busy: "The demo is busy, try again later.",
};

function messageFor(e: unknown): string {
  if (e instanceof ApiError) return (e.code && MESSAGES[e.code]) || (e.status === 0 ? e.message : "Something went wrong. Please try again.");
  return "Something went wrong. Please try again.";
}

/** Handler login, plus "Try the demo" which gives the visitor a workspace of their own. */
export function Login() {
  useDocumentTitle("Log in – Onboardly");
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const ended = params.get("ended") === "1";
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<"login" | "demo" | null>(null);
  // Each error shows under the button that caused it, so nothing above the pointer moves.
  const [error, setError] = useState<{ from: "login" | "demo"; text: string } | null>(null);
  // Fields the login error is about: they get aria-invalid and point to the message.
  const [invalid, setInvalid] = useState<{ username: boolean; password: boolean }>({ username: false, password: false });
  const loginErrorId = useId();
  const demoErrorId = useId();

  async function run(kind: "login" | "demo", call: () => Promise<unknown>) {
    // The buttons stay focusable while busy (aria-disabled, so focus is not lost): ignore presses here.
    if (busy) return;
    setBusy(kind);
    setError(null);
    setInvalid({ username: false, password: false });
    try {
      await call();
      navigate("/admin/students", { replace: true });
    } catch (e) {
      setError({ from: kind, text: messageFor(e) });
      if (e instanceof ApiError && e.code === "invalid_login") setInvalid({ username: true, password: true });
      setBusy(null);
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const missing = { username: !username.trim(), password: !password };
    if (missing.username || missing.password) {
      setInvalid(missing);
      setError({ from: "login", text: "Enter your username and password." });
      return;
    }
    void run("login", () => login(username.trim(), password));
  }

  const edit = (field: "username" | "password", set: (v: string) => void) => (v: string) => {
    set(v);
    if (invalid[field]) setInvalid({ ...invalid, [field]: false });
  };
  const fieldError = (field: "username" | "password") =>
    invalid[field] ? { error: true, "aria-describedby": loginErrorId } : {};
  const busyProps = { "aria-disabled": busy !== null || undefined, className: "w-full aria-disabled:opacity-50 aria-disabled:cursor-not-allowed" };

  return (
    <div className="flex min-h-screen flex-col">
      <main id="main" className="flex flex-1 items-start justify-center px-4 py-10 sm:items-center">
        <div className="flex w-full max-w-md flex-col gap-6 rounded-2xl border border-border bg-card p-5 sm:p-8">
          <Logos />
          <h1 className="text-2xl font-semibold">Log in</h1>
          {ended ? (
            <p role="status" className="rounded-xl bg-muted px-4 py-3 text-sm">
              Your session has ended.
            </p>
          ) : null}
          <form onSubmit={submit} noValidate className="flex flex-col gap-4">
            <Input
              label="Username"
              name="username"
              autoComplete="username"
              value={username}
              onChange={edit("username", setUsername)}
              {...fieldError("username")}
            />
            <Input
              label="Password"
              name="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={edit("password", setPassword)}
              {...fieldError("password")}
            />
            <Button type="submit" {...busyProps}>
              {busy === "login" ? "Logging in…" : "Log in"}
            </Button>
            <ErrorMessage id={loginErrorId} text={error?.from === "login" ? error.text : null} />
          </form>
          <div className="flex items-center gap-3 text-sm text-muted-foreground" aria-hidden>
            <span className="h-px flex-1 bg-border" />
            or
            <span className="h-px flex-1 bg-border" />
          </div>
          <div className="flex flex-col gap-2">
            <Button type="button" variant="outline" onClick={() => void run("demo", startDemo)} {...busyProps}>
              {busy === "demo" ? "Starting demo…" : "Try the demo"}
            </Button>
            <ErrorMessage id={demoErrorId} text={error?.from === "demo" ? error.text : null} />
            <p className="text-sm text-muted-foreground">Your own demo workspace, deleted after 24 hours.</p>
            <p className="text-sm text-muted-foreground">{DEMO_TIP}</p>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}

function ErrorMessage({ id, text }: { id: string; text: string | null }) {
  return text ? (
    <p id={id} role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">
      {text}
    </p>
  ) : null;
}
