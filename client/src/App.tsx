import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useState } from "react";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import { trpc } from "./lib/trpc";
import Home from "./pages/Home";
import NotFound from "@/pages/NotFound";

function Router() {
  return (
    <Switch>
      <Route path="/" component={Home} />
      <Route path="/404" component={NotFound} />
      <Route component={NotFound} />
    </Switch>
  );
}

function AuthShell({ children }: { children: React.ReactNode }) {
  return <div className="auth-shell"><div className="auth-brand"><div className="brand-mark" aria-hidden="true"><span /><span /></div><div><strong>Nasroute</strong><small>VANSALE CONTROL</small></div></div>{children}<p className="auth-footnote">Secure access for your vehicle stock and deliveries.</p></div>;
}

function LoginScreen({ onLoggedIn }: { onLoggedIn: () => void }) {
  const login = trpc.auth.login.useMutation({ onSuccess: onLoggedIn });
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  return <AuthShell><form className="auth-card" onSubmit={(event) => { event.preventDefault(); login.mutate({ username, password }); }}><span className="eyebrow">SECURE LOGIN</span><h1>Sign in to Nasroute</h1><p>Use your Admin or Driver account to continue.</p><label>Username<input autoFocus value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" /></label><label>Password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" /></label>{login.error && <div className="auth-error">{login.error.message}</div>}<button className="button primary full-width" disabled={login.isPending}>{login.isPending ? "Signing in…" : "Sign in"}</button></form></AuthShell>;
}

function SetupScreen({ onComplete }: { onComplete: () => void }) {
  const setup = trpc.auth.setup.useMutation({ onSuccess: onComplete });
  const [form, setForm] = useState({ adminUsername: "admin", adminPassword: "", driverUsername: "driver", driverPassword: "" });
  return <AuthShell><form className="auth-card setup-card" onSubmit={(event) => { event.preventDefault(); setup.mutate(form); }}><span className="eyebrow">FIRST-TIME SETUP</span><h1>Create secure accounts</h1><p>Create one Admin account for PC stock management and one Driver account for phone deliveries.</p><div className="auth-divider">ADMIN / PC</div><label>Admin username<input value={form.adminUsername} onChange={(event) => setForm({ ...form, adminUsername: event.target.value })} autoComplete="username" /></label><label>Admin password<input type="password" value={form.adminPassword} onChange={(event) => setForm({ ...form, adminPassword: event.target.value })} autoComplete="new-password" placeholder="At least 8 characters" /></label><div className="auth-divider">DRIVER / PHONE</div><label>Driver username<input value={form.driverUsername} onChange={(event) => setForm({ ...form, driverUsername: event.target.value })} autoComplete="username" /></label><label>Driver password<input type="password" value={form.driverPassword} onChange={(event) => setForm({ ...form, driverPassword: event.target.value })} autoComplete="new-password" placeholder="At least 8 characters" /></label>{setup.error && <div className="auth-error">{setup.error.message}</div>}<button className="button primary full-width" disabled={setup.isPending}>{setup.isPending ? "Creating accounts…" : "Create accounts and enter Nasroute"}</button></form></AuthShell>;
}

function AuthGate() {
  const utils = trpc.useUtils();
  const setupStatus = trpc.auth.setupStatus.useQuery();
  const me = trpc.auth.me.useQuery(undefined, { enabled: setupStatus.data?.needsSetup === false });
  if (setupStatus.isLoading || (setupStatus.data?.needsSetup === false && me.isLoading)) return <AuthShell><div className="auth-loading">Checking secure access…</div></AuthShell>;
  if (setupStatus.data?.needsSetup) return <SetupScreen onComplete={() => { void utils.auth.setupStatus.invalidate(); void utils.auth.me.invalidate(); }} />;
  if (!me.data) return <LoginScreen onLoggedIn={() => { void utils.auth.me.invalidate(); }} />;
  return <Router />;
}

function App() {
  return <ErrorBoundary><ThemeProvider defaultTheme="light"><TooltipProvider><Toaster /><AuthGate /></TooltipProvider></ThemeProvider></ErrorBoundary>;
}

export default App;
