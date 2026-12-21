import { Schema, type Types } from "mongoose";
import { defineModel } from "./model.js";

/**
 * Configuración versionada: cada cambio inserta una versión nueva y se lee la más alta.
 * `stockPaymentPolicy` permanece en null hasta definir P-02.
 */
export interface SettingRecord {
  version: number;
  whatsappNumber: string | null;
  contact: { instagram?: string | undefined; address?: string | undefined; hours?: string | undefined; email?: string | undefined };
  defaultLeadTimeDays: number;
  onDemandDepositBps: number;
  stockPaymentPolicy: null;
  createdBy: Types.ObjectId | null;
  createdAt: Date;
}

const settingSchema = new Schema<SettingRecord>({
  version: { type: Number, required: true, min: 1 },
  whatsappNumber: { type: String, default: null, match: /^\d{8,15}$/ },
  contact: {
    type: new Schema({
      instagram: { type: String, maxlength: 100 },
      address: { type: String, maxlength: 300 },
      hours: { type: String, maxlength: 200 },
      email: { type: String, maxlength: 254 }
    }, { _id: false, strict: "throw" }),
    default: () => ({})
  },
  defaultLeadTimeDays: { type: Number, required: true, min: 1, max: 120 },
  onDemandDepositBps: { type: Number, required: true, min: 0, max: 10_000 },
  stockPaymentPolicy: { type: Schema.Types.Mixed, default: null },
  createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null }
}, { timestamps: { createdAt: true, updatedAt: false }, collection: "settings", versionKey: false, strict: "throw" });
settingSchema.index({ version: 1 }, { unique: true });

export const SettingModel = defineModel<SettingRecord>("Setting", settingSchema);

/** Valores de la versión 1: 7 días y adelanto del 50 % son reglas del dueño (RN-01, RN-06). */
export const INITIAL_SETTINGS = {
  whatsappNumber: null,
  contact: {},
  defaultLeadTimeDays: 7,
  onDemandDepositBps: 5000,
  stockPaymentPolicy: null
} as const;
