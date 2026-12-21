import type { Request, Response } from "express";
import { CreateRoleSchema, PERMISSION_GROUPS, UpdateRoleSchema } from "@goat2caps/shared";
import { actorOf } from "../../middleware/authenticate.js";
import { parseInput } from "../../middleware/validate.js";
import { objectIdParam } from "../params.js";
import * as rolesService from "./roles.service.js";

export const rolesController = {
  permissions(_request: Request, response: Response) {
    response.json({ data: PERMISSION_GROUPS });
  },
  async list(_request: Request, response: Response) {
    response.json({ data: await rolesService.listRoles() });
  },
  async create(request: Request, response: Response) {
    const input = parseInput(CreateRoleSchema, request.body, "INVALID_ROLE");
    response.status(201).json({ data: await rolesService.createRole(input, actorOf(request)) });
  },
  async update(request: Request, response: Response) {
    const id = objectIdParam(request, "id", "El rol no existe");
    const input = parseInput(UpdateRoleSchema, request.body, "INVALID_ROLE");
    response.json({ data: await rolesService.updateRole(id, input, actorOf(request)) });
  }
};
