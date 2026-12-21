import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SYSTEM_ROLE_KEYS, PERMISSION_VALUES } from "@goat2caps/shared";
import { requireDatabase } from "../src/database/connection.js";
import { assertDatabaseReady, DatabaseNotReadyError, migrateDatabase } from "../src/database/setup.js";
import { RoleModel, SettingModel } from "../src/models/index.js";
import { nextCode } from "../src/services/counters.js";
import { inTransaction } from "../src/database/transaction.js";
import { startTestDatabase } from "./support/database.js";

let database: Awaited<ReturnType<typeof startTestDatabase>>;

beforeAll(async () => {
  database = await startTestDatabase({ migrate: false });
});
afterAll(async () => {
  await database.stop();
});

describe("preparación de la base de datos", () => {
  it("la API no arranca sobre una base sin migrar", async () => {
    await expect(assertDatabaseReady(requireDatabase())).rejects.toBeInstanceOf(DatabaseNotReadyError);
  });

  it("db:migrate es idempotente y deja roles de sistema y configuración inicial", async () => {
    await migrateDatabase(requireDatabase());
    await migrateDatabase(requireDatabase());
    await expect(assertDatabaseReady(requireDatabase())).resolves.toBeUndefined();

    const admin = await RoleModel.findOne({ key: SYSTEM_ROLE_KEYS.ADMIN }).lean();
    expect(admin?.permissions).toHaveLength(PERMISSION_VALUES.length);
    const participant = await RoleModel.findOne({ key: SYSTEM_ROLE_KEYS.PARTICIPANT }).lean();
    // P-01 pendiente: el Participante nace sin permisos.
    expect(participant?.permissions).toEqual([]);

    const settings = await SettingModel.find().lean();
    expect(settings).toHaveLength(1);
    expect(settings[0]).toMatchObject({ version: 1, defaultLeadTimeDays: 7, onDemandDepositBps: 5000, stockPaymentPolicy: null });
  });

  it("migrar de nuevo no borra permisos asignados al Participante", async () => {
    await RoleModel.updateOne({ key: SYSTEM_ROLE_KEYS.PARTICIPANT }, { $set: { permissions: ["orders:read"] } });
    await migrateDatabase(requireDatabase());
    const participant = await RoleModel.findOne({ key: SYSTEM_ROLE_KEYS.PARTICIPANT }).lean();
    expect(participant?.permissions).toEqual(["orders:read"]);
  });

  it("el validador $jsonSchema rechaza documentos inválidos aunque se salten Mongoose", async () => {
    await expect(requireDatabase().collection("settings").insertOne({ version: 99, defaultLeadTimeDays: 0, onDemandDepositBps: 5000 }))
      .rejects.toThrow();
  });

  it("los códigos de negocio son únicos aun con peticiones simultáneas", async () => {
    const now = new Date("2026-05-01T12:00:00Z");
    const codes = await Promise.all(Array.from({ length: 20 }, () => nextCode("PED", { yearly: true, now })));
    expect(new Set(codes).size).toBe(20);
    expect(codes).toContain("PED-2026-000001");
    expect(codes).toContain("PED-2026-000020");
  });

  it("un código usado en una transacción fallida se revierte", async () => {
    const before = await nextCode("ADQ");
    await expect(inTransaction(async (session) => {
      await nextCode("ADQ", { session });
      throw new Error("falla a propósito");
    })).rejects.toThrow("falla a propósito");
    const after = await nextCode("ADQ");
    expect(Number(after.slice(-6)) - Number(before.slice(-6))).toBe(1);
  });
});
