import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryRouter, RouterProvider } from "react-router";
import { visibleNav } from "../src/admin/navigation.js";
import { AuthProvider } from "../src/lib/auth.js";
import { routes } from "../src/router.js";
import { adminUser, fakeApi } from "./fake-api.js";

function renderAt(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider><RouterProvider router={router} /></AuthProvider>
    </QueryClientProvider>
  );
  return router;
}

const signedOut = { "GET /api/auth/me": () => ({ status: 401, body: { error: { code: "UNAUTHENTICATED", message: "Inicia sesión" } } }) };

describe("panel administrativo", () => {
  it("sin sesión, /admin lleva al login", async () => {
    fakeApi(signedOut);
    const router = renderAt("/admin/usuarios");
    expect(await screen.findByRole("button", { name: "Entrar" })).toBeTruthy();
    expect(router.state.location.pathname).toBe("/admin/login");
  });

  it("muestra el mensaje del servidor si el login falla", async () => {
    fakeApi({
      ...signedOut,
      "GET /api/auth/csrf": () => ({ status: 200, body: { data: { csrfToken: "t", headerName: "X-CSRF-Token" } } }),
      "POST /api/auth/login": () => ({ status: 401, body: { error: { code: "INVALID_CREDENTIALS", message: "Correo o contraseña incorrectos" } } })
    });
    renderAt("/admin/login");
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("Correo"), "a@b.com");
    await user.type(screen.getByLabelText("Contraseña"), "x");
    await user.click(screen.getByRole("button", { name: "Entrar" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Correo o contraseña incorrectos");
  });

  it("con contraseña temporal obliga a cambiarla antes de entrar al panel", async () => {
    fakeApi({ "GET /api/auth/me": () => ({ status: 200, body: { data: { user: { ...adminUser, mustChangePassword: true }, csrfToken: "t" } } }) });
    const router = renderAt("/admin");
    expect(await screen.findByRole("heading", { name: "Cambiar contraseña" })).toBeTruthy();
    expect(router.state.location.pathname).toBe("/admin/cambiar-contrasena");
  });

  it("el menú solo muestra módulos permitidos y una ruta sin permiso muestra 'Sin acceso'", async () => {
    const limited = { ...adminUser, permissions: ["audit:read"] };
    expect(visibleNav((permission) => limited.permissions.includes(permission)).map((item) => item.label)).toEqual(["Auditoría"]);
    fakeApi({ "GET /api/auth/me": () => ({ status: 200, body: { data: { user: limited, csrfToken: "t" } } }) });
    renderAt("/admin/usuarios");
    expect(await screen.findByText("Sin acceso")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Usuarios" })).toBeNull();
  });

  it("al salir vuelve al login y no conserva la sesión anterior", async () => {
    let signedIn = true;
    fakeApi({
      "GET /api/auth/me": () => signedIn
        ? { status: 200, body: { data: { user: adminUser, csrfToken: "t" } } }
        : { status: 401, body: { error: { code: "UNAUTHENTICATED", message: "Inicia sesión" } } },
      "POST /api/auth/logout": () => { signedIn = false; return { status: 204 }; }
    });
    const router = renderAt("/admin");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Salir" }));
    expect(await screen.findByRole("button", { name: "Entrar" })).toBeTruthy();
    expect(router.state.location.pathname).toBe("/admin/login");
  });
});
