import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Page, RoleView, UserView } from "@goat2caps/shared";
import { Button } from "../../../components/ui/Button.js";
import { Alert, Badge, Card, Notice, PageHeader, Spinner } from "../../../components/ui/Feedback.js";
import { SelectField, TextField } from "../../../components/ui/Field.js";
import { errorMessage, http } from "../../../lib/api-client.js";
import { useAuth } from "../../../lib/auth.js";
import { formatDateTime } from "../../../lib/format.js";

const USERS_KEY = ["admin", "users"] as const;

export function UsersPage() {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const users = useQuery({ queryKey: USERS_KEY, queryFn: () => http.get<Page<UserView>>("/api/admin/users?limit=100") });
  const canListRoles = auth.can("roles:manage");
  const roles = useQuery({
    queryKey: ["admin", "roles"],
    queryFn: () => http.get<RoleView[]>("/api/admin/roles"),
    enabled: canListRoles
  });

  const update = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) => http.patch<UserView>(`/api/admin/users/${id}`, body),
    onSuccess: () => {
      setMessage("Usuario actualizado");
      void queryClient.invalidateQueries({ queryKey: USERS_KEY });
    }
  });

  const activeRoles = roles.data?.filter((role) => role.active) ?? [];

  return (
    <>
      <PageHeader
        title="Usuarios"
        description="Cuentas internas del panel. No se eliminan: se desactivan para conservar el historial."
        actions={<Button onClick={() => setCreating(!creating)}>{creating ? "Cerrar" : "Nuevo usuario"}</Button>}
      />
      <div className="space-y-6">
        {message && <Notice>{message}</Notice>}
        {update.error && <Alert>{errorMessage(update.error)}</Alert>}
        {creating && (
          <CreateUserForm
            roles={activeRoles}
            onCreated={() => {
              setCreating(false);
              setMessage("Usuario creado. Deberá cambiar la contraseña temporal al entrar.");
              void queryClient.invalidateQueries({ queryKey: USERS_KEY });
            }}
          />
        )}
        <Card>
          {users.isPending && <Spinner />}
          {users.error && <Alert>{errorMessage(users.error)}</Alert>}
          {users.data && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[44rem] text-left text-sm">
                <thead className="text-xs uppercase tracking-wider text-muted">
                  <tr><th className="py-2">Nombre</th><th>Correo</th><th>Rol</th><th>Estado</th><th>Último acceso</th><th className="text-right">Acciones</th></tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {users.data.items.map((user) => (
                    <tr key={user.id}>
                      <td className="py-3 font-semibold">{user.name}</td>
                      <td className="text-muted">{user.email}</td>
                      <td>
                        {canListRoles && user.id !== auth.user?.id ? (
                          <select
                            aria-label={`Rol de ${user.name}`}
                            className="rounded border border-line bg-ink px-2 py-1"
                            value={user.role.id}
                            onChange={(event) => update.mutate({ id: user.id, body: { roleId: event.target.value } })}
                          >
                            {activeRoles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}
                          </select>
                        ) : user.role.name}
                      </td>
                      <td className="space-x-1">
                        <Badge tone={user.active ? "success" : "neutral"}>{user.active ? "Activo" : "Inactivo"}</Badge>
                        {user.mustChangePassword && <Badge tone="warning">Clave temporal</Badge>}
                      </td>
                      <td className="text-muted">{formatDateTime(user.lastLoginAt)}</td>
                      <td className="space-x-2 text-right">
                        {user.id !== auth.user?.id && (
                          <>
                            <Button variant="ghost" onClick={() => update.mutate({ id: user.id, body: { active: !user.active } })}>
                              {user.active ? "Desactivar" : "Activar"}
                            </Button>
                            <ResetPasswordButton user={user} onDone={() => setMessage(`Contraseña temporal asignada a ${user.name}`)} />
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </>
  );
}

function CreateUserForm({ roles, onCreated }: { roles: RoleView[]; onCreated: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const create = useMutation({
    mutationFn: (body: Record<string, string>) => http.post<UserView>("/api/admin/users", body),
    onSuccess: onCreated,
    onError: (caught) => setError(errorMessage(caught))
  });
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    create.mutate(Object.fromEntries(["name", "email", "roleId", "temporaryPassword"].map((key) => [key, String(form.get(key) ?? "")])));
  }
  return (
    <Card title="Nuevo usuario">
      <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
        {error && <div className="sm:col-span-2"><Alert>{error}</Alert></div>}
        <TextField label="Nombre" name="name" required />
        <TextField label="Correo" name="email" type="email" required />
        <SelectField label="Rol" name="roleId" required defaultValue="">
          <option value="" disabled>Elige un rol</option>
          {roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}
        </SelectField>
        <TextField label="Contraseña temporal" name="temporaryPassword" type="text" autoComplete="off" hint="Mínimo 12 caracteres; se pedirá cambiarla al entrar" required />
        <div className="sm:col-span-2"><Button type="submit" disabled={create.isPending}>Crear usuario</Button></div>
      </form>
    </Card>
  );
}

function ResetPasswordButton({ user, onDone }: { user: UserView; onDone: () => void }) {
  const reset = useMutation({
    mutationFn: (temporaryPassword: string) => http.post(`/api/admin/users/${user.id}/reset-password`, { temporaryPassword }),
    onSuccess: onDone,
    onError: (caught) => window.alert(errorMessage(caught))
  });
  return (
    <Button
      variant="ghost"
      onClick={() => {
        const value = window.prompt(`Contraseña temporal para ${user.name} (mínimo 12 caracteres). Se cerrarán sus sesiones.`);
        if (value) reset.mutate(value);
      }}
    >
      Restablecer clave
    </Button>
  );
}
