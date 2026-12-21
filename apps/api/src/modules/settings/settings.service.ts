import type { PublicSettingsView, SettingsView } from "@goat2caps/shared";
import { normalizePhone } from "@goat2caps/shared";
import { inTransaction } from "../../database/transaction.js";
import { conflict } from "../../errors/app-error.js";
import { SettingModel, type SettingRecord } from "../../models/index.js";
import { writeAudit, type Actor } from "../../services/audit.js";

async function latest(): Promise<SettingRecord> {
  const current = await SettingModel.findOne().sort({ version: -1 }).lean();
  if (!current) throw new Error("Settings are missing: run npm run db:migrate");
  return current;
}

function toView(setting: SettingRecord): SettingsView {
  return {
    version: setting.version,
    whatsappNumber: setting.whatsappNumber,
    contact: { ...setting.contact },
    defaultLeadTimeDays: setting.defaultLeadTimeDays,
    onDemandDepositBps: setting.onDemandDepositBps,
    stockPaymentPolicy: null,
    updatedAt: setting.createdAt ? new Date(setting.createdAt).toISOString() : null
  };
}

/** Quita campos vacíos: un texto en blanco borra ese dato de contacto. */
function cleanContact(contact: SettingRecord["contact"]): SettingRecord["contact"] {
  return Object.fromEntries(Object.entries(contact).filter(([, value]) => typeof value === "string" && value.length > 0));
}

export async function getSettings(): Promise<SettingsView> {
  return toView(await latest());
}

export async function getPublicSettings(): Promise<PublicSettingsView> {
  const current = await latest();
  return { whatsappNumber: current.whatsappNumber, contact: { ...current.contact }, defaultLeadTimeDays: current.defaultLeadTimeDays };
}

/**
 * Guarda una versión nueva (nunca sobrescribe). El índice único de `version` impide que dos
 * guardados simultáneos creen la misma versión. El 50 % de adelanto no es editable aquí: es
 * una regla del dueño (RN-01).
 */
export async function updateSettings(
  input: {
    whatsappNumber?: string | null | undefined;
    contact?: SettingRecord["contact"] | undefined;
    defaultLeadTimeDays?: number | undefined;
  },
  actor: Actor
): Promise<SettingsView> {
  const created = await inTransaction(async (session) => {
    const current = await SettingModel.findOne().sort({ version: -1 }).session(session).lean();
    if (!current) throw new Error("Settings are missing");
    const next = {
      version: current.version + 1,
      whatsappNumber: input.whatsappNumber === undefined
        ? current.whatsappNumber
        : input.whatsappNumber === null ? null : normalizePhone(input.whatsappNumber),
      contact: input.contact ? cleanContact(input.contact) : current.contact,
      defaultLeadTimeDays: input.defaultLeadTimeDays ?? current.defaultLeadTimeDays,
      onDemandDepositBps: current.onDemandDepositBps,
      stockPaymentPolicy: null,
      createdBy: actor.userId
    };
    try {
      const [setting] = await SettingModel.create([next], { session });
      if (!setting) throw new Error("Setting was not created");
      await writeAudit(actor, {
        action: "settings.updated",
        entity: "settings",
        entityId: setting._id,
        before: { version: current.version, whatsappNumber: current.whatsappNumber, contact: current.contact, defaultLeadTimeDays: current.defaultLeadTimeDays },
        after: { version: next.version, whatsappNumber: next.whatsappNumber, contact: next.contact, defaultLeadTimeDays: next.defaultLeadTimeDays }
      }, session);
      return setting.toObject();
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) {
        throw conflict("SETTINGS_CHANGED", "La configuración cambió mientras la editabas; vuelve a cargarla");
      }
      throw error;
    }
  });
  return toView(created);
}
