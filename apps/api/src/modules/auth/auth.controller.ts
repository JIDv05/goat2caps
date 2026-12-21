import type { Request, Response } from "express";
import { ChangePasswordSchema, LoginSchema } from "@goat2caps/shared";
import type { Environment } from "../../config/env.js";
import { actorOf, requireAuth } from "../../middleware/authenticate.js";
import { parseInput } from "../../middleware/validate.js";
import { clearSessionCookies, readCookie, setCsrfCookie, setSessionCookies } from "../../security/cookies.js";
import { toSessionUser } from "../views.js";
import * as authService from "./auth.service.js";

export function createAuthController(environment: Environment) {
  return {
    async csrf(request: Request, response: Response) {
      const token = await authService.csrfTokenFor(readCookie(request, environment.SESSION_COOKIE_NAME));
      setCsrfCookie(response, environment, token);
      response.json({ data: { csrfToken: token, headerName: environment.CSRF_HEADER_NAME } });
    },

    async login(request: Request, response: Response) {
      const input = parseInput(LoginSchema, request.body, "INVALID_LOGIN");
      const result = await authService.login(environment, input.email, input.password, actorOf(request));
      setSessionCookies(response, environment, result.session.sessionToken, result.session.csrfToken, result.session.absoluteExpiresAt);
      response.json({ data: { user: result.user, csrfToken: result.session.csrfToken } });
    },

    async logout(request: Request, response: Response) {
      const auth = requireAuth(request);
      await authService.logout(auth.session._id.toString(), actorOf(request));
      clearSessionCookies(response, environment);
      response.status(204).end();
    },

    me(request: Request, response: Response) {
      const auth = requireAuth(request);
      response.json({ data: { user: toSessionUser(auth.user, auth.role), csrfToken: auth.session.csrfToken } });
    },

    async changePassword(request: Request, response: Response) {
      const auth = requireAuth(request);
      const input = parseInput(ChangePasswordSchema, request.body, "INVALID_PASSWORD_CHANGE");
      const result = await authService.changePassword(
        environment, auth.user._id.toString(), input.currentPassword, input.newPassword, actorOf(request)
      );
      setSessionCookies(response, environment, result.session.sessionToken, result.session.csrfToken, result.session.absoluteExpiresAt);
      response.json({ data: { user: result.user, csrfToken: result.session.csrfToken } });
    }
  };
}
