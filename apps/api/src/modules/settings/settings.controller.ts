import type { Request, Response } from "express";
import { UpdateSettingsSchema } from "@goat2caps/shared";
import { actorOf } from "../../middleware/authenticate.js";
import { parseInput } from "../../middleware/validate.js";
import * as settingsService from "./settings.service.js";

export const settingsController = {
  async get(_request: Request, response: Response) {
    response.json({ data: await settingsService.getSettings() });
  },
  async update(request: Request, response: Response) {
    const input = parseInput(UpdateSettingsSchema, request.body, "INVALID_SETTINGS");
    response.json({ data: await settingsService.updateSettings(input, actorOf(request)) });
  },
  async publicView(_request: Request, response: Response) {
    response.setHeader("Cache-Control", "public, max-age=60");
    response.json({ data: await settingsService.getPublicSettings() });
  }
};
