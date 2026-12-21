import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { PasswordSchema, type SessionUser } from "@goat2caps/shared";
import { Button } from "../../../components/ui/Button.js";
import { Alert } from "../../../components/ui/Feedback.js";
import { TextField } from "../../../components/ui/Field.js";
import { errorMessage, http } from "../../../lib/api-client.js";
import { useAuth } from "../../../lib/auth.js";

export function ChangePasswordPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const newPassword = String(form.get("newPassword") ?? "");
    if (newPassword !== String(form.get("confirmation") ?? "")) {
      setError("Las contraseñas nuevas no coinciden");
      return;
    }
    const check = PasswordSchema.safeParse(newPassword);
    if (!check.success) {
      setError(check.error.issues[0]?.message ?? "Contraseña inválida");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const data = await http.post<{ user: SessionUser; csrfToken: string }>("/api/auth/change-password", {
        currentPassword: String(form.get("currentPassword") ?? ""),
        newPassword
      });
      auth.signedIn(data.user, data.csrfToken);
      navigate("/admin", { replace: true });
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <form onSubmit={onSubmit} className="w-full max-w-sm space-y-5 rounded-lg border border-line bg-surface p-8" noValidate>
        <h1 className="font-display text-3xl uppercase">Cambiar contraseña</h1>
        {auth.user?.mustChangePassword && <p className="text-sm text-muted">Tu contraseña es temporal. Elige una nueva para continuar.</p>}
        {error && <Alert>{error}</Alert>}
        <TextField label="Contraseña actual" name="currentPassword" type="password" autoComplete="current-password" required />
        <TextField label="Nueva contraseña" name="newPassword" type="password" autoComplete="new-password" hint="Mínimo 12 caracteres" required />
        <TextField label="Repite la nueva contraseña" name="confirmation" type="password" autoComplete="new-password" required />
        <Button type="submit" className="w-full" disabled={busy}>{busy ? "Guardando…" : "Guardar"}</Button>
        <p className="text-xs text-muted">Al cambiarla se cierran tus otras sesiones abiertas.</p>
      </form>
    </main>
  );
}
