import { Router } from "express";
import { PERMISSIONS } from "@goat2caps/shared";
import { requirePermission } from "../../middleware/require-permission.js";
import { settingsController } from "./settings.controller.js";

export function createSettingsRouter(): Router {
  const router = Router();
  router.use(requirePermission(PERMISSIONS.SETTINGS_MANAGE));
  router.get("/", settingsController.get);
  router.put("/", settingsController.update);
  return router;
}
