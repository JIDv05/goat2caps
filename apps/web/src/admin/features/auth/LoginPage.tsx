import { useState, type FormEvent } from "react";
import { Navigate, useLocation, useNavigate } from "react-router";
import type { SessionUser } from "@goat2caps/shared";
import { Button } from "../../../components/ui/Button.js";
import { Alert } from "../../../components/ui/Feedback.js";
import { TextField } from "../../../components/ui/Field.js";
import { Logo } from "../../../components/ui/Logo.js";
import { errorMessage, http } from "../../../lib/api-client.js";
import { useAuth } from "../../../lib/auth.js";

export function LoginPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (auth.status === "signed-in") return <Navigate to="/admin" replace />;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    try {
      const data = await http.post<{ user: SessionUser; csrfToken: string }>("/api/auth/login", {
        email: String(form.get("email") ?? ""),
        password: String(form.get("password") ?? "")
      });
      auth.signedIn(data.user, data.csrfToken);
      const from = (location.state as { from?: string } | null)?.from;
      navigate(data.user.mustChangePassword ? "/admin/cambiar-contrasena" : from ?? "/admin", { replace: true });
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <form onSubmit={onSubmit} className="w-full max-w-sm space-y-5 rounded-lg border border-line bg-surface p-8" noValidate>
        <div className="text-center">
          <Logo className="text-4xl" />
          <p className="mt-2 text-xs uppercase tracking-[0.3em] text-muted">Panel administrativo</p>
        </div>
        {error && <Alert>{error}</Alert>}
        <TextField label="Correo" name="email" type="email" autoComplete="username" required />
        <TextField label="Contraseña" name="password" type="password" autoComplete="current-password" required />
        <Button type="submit" className="w-full" disabled={busy}>{busy ? "Entrando…" : "Entrar"}</Button>
      </form>
    </main>
  );
}
