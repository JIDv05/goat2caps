import type { Request, Response } from "express";
import { CreateUserSchema, ListUsersQuerySchema, ResetUserPasswordSchema, UpdateUserSchema } from "@goat2caps/shared";
import { actorOf } from "../../middleware/authenticate.js";
import { parseInput } from "../../middleware/validate.js";
import { objectIdParam } from "../params.js";
import * as usersService from "./users.service.js";

export const usersController = {
  async list(request: Request, response: Response) {
    response.json({ data: await usersService.listUsers(parseInput(ListUsersQuerySchema, request.query)) });
  },
  async get(request: Request, response: Response) {
    response.json({ data: await usersService.getUser(objectIdParam(request, "id", "El usuario no existe")) });
  },
  async create(request: Request, response: Response) {
    const input = parseInput(CreateUserSchema, request.body, "INVALID_USER");
    response.status(201).json({ data: await usersService.createUser(input, actorOf(request)) });
  },
  async update(request: Request, response: Response) {
    const id = objectIdParam(request, "id", "El usuario no existe");
    const input = parseInput(UpdateUserSchema, request.body, "INVALID_USER");
    response.json({ data: await usersService.updateUser(id, input, actorOf(request)) });
  },
  async resetPassword(request: Request, response: Response) {
    const id = objectIdParam(request, "id", "El usuario no existe");
    const input = parseInput(ResetUserPasswordSchema, request.body, "INVALID_PASSWORD");
    await usersService.resetUserPassword(id, input.temporaryPassword, actorOf(request));
    response.status(204).end();
  }
};
