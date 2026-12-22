import { normalizePhone, normalizeText, type Page, type SupplierView } from "@goat2caps/shared";
import type { Types } from "mongoose";
import { inTransaction } from "../../database/transaction.js";
import { conflict, notFound } from "../../errors/app-error.js";
import { SupplierModel, type SupplierRecord } from "../../models/index.js";
import { writeAudit, type Actor } from "../../services/audit.js";
import { nextCode } from "../../services/counters.js";
import { escapeRegex } from "../query.js";

export interface SupplierInput {
  tradeName?: string | undefined;
  contactName?: string | undefined;
  phone?: string | undefined;
  whatsapp?: string | undefined;
  address?: string | undefined;
  notes?: string | undefined;
  defaultLeadTimeDays?: number | null | undefined;
  active?: boolean | undefined;
}

type SupplierDoc = SupplierRecord & { _id: Types.ObjectId };

/** Vacío = sin dato; si no, dígitos con código de país. */
const phoneOrNull = (value: string | undefined) => (value ? normalizePhone(value) : null);

function toView(supplier: SupplierDoc): SupplierView {
  return {
    id: supplier._id.toString(),
    code: supplier.code,
    tradeName: supplier.tradeName,
    contactName: supplier.contactName,
    phone: supplier.phone,
    whatsapp: supplier.whatsapp,
    address: supplier.address,
    notes: supplier.notes,
    defaultLeadTimeDays: supplier.defaultLeadTimeDays,
    active: supplier.active,
    createdAt: supplier.createdAt.toISOString(),
    updatedAt: supplier.updatedAt.toISOString()
  };
}

function snapshot(supplier: SupplierDoc) {
  const { code, tradeName, contactName, phone, whatsapp, address, defaultLeadTimeDays, active } = supplier;
  return { code, tradeName, contactName, phone, whatsapp, address, defaultLeadTimeDays, active };
}

const searchTextOf = (supplier: Pick<SupplierRecord, "tradeName" | "contactName" | "code" | "phone">) =>
  normalizeText([supplier.tradeName, supplier.contactName, supplier.code, supplier.phone].filter(Boolean).join(" "));

export async function listSuppliers(query: { page: number; limit: number; q?: string | undefined; active?: "true" | "false" | undefined }): Promise<Page<SupplierView>> {
  const filter: Record<string, unknown> = {};
  if (query.q) filter.searchText = new RegExp(escapeRegex(normalizeText(query.q)));
  if (query.active) filter.active = query.active === "true";
  const [items, total] = await Promise.all([
    SupplierModel.find(filter).sort({ tradeName: 1, _id: 1 }).skip((query.page - 1) * query.limit).limit(query.limit).lean(),
    SupplierModel.countDocuments(filter)
  ]);
  return { items: items.map(toView), page: query.page, limit: query.limit, total };
}

export async function getSupplier(id: string): Promise<SupplierView> {
  const supplier = await SupplierModel.findById(id).lean();
  if (!supplier) throw notFound("El proveedor no existe");
  return toView(supplier);
}

export async function createSupplier(input: SupplierInput & { tradeName: string }, actor: Actor): Promise<SupplierView> {
  const supplier = await inTransaction(async (session) => {
    if (await SupplierModel.exists({ nameKey: normalizeText(input.tradeName) }).session(session)) {
      throw conflict("DUPLICATE_NAME", "Ya existe un proveedor con ese nombre");
    }
    const code = await nextCode("PRV", { session });
    const data = {
      code,
      tradeName: input.tradeName,
      nameKey: normalizeText(input.tradeName),
      contactName: input.contactName ?? "",
      phone: phoneOrNull(input.phone),
      whatsapp: phoneOrNull(input.whatsapp),
      address: input.address ?? "",
      notes: input.notes ?? "",
      defaultLeadTimeDays: input.defaultLeadTimeDays ?? null,
      active: true,
      createdBy: actor.userId
    };
    const [created] = await SupplierModel.create([{ ...data, searchText: searchTextOf(data) }], { session });
    if (!created) throw new Error("Supplier was not created");
    await writeAudit(actor, { action: "supplier.created", entity: "supplier", entityId: created._id, after: snapshot(created) }, session);
    return created.toObject();
  });
  return toView(supplier);
}

export async function updateSupplier(id: string, input: SupplierInput, actor: Actor): Promise<SupplierView> {
  const supplier = await inTransaction(async (session) => {
    const current = await SupplierModel.findById(id).session(session);
    if (!current) throw notFound("El proveedor no existe");
    const before = snapshot(current);
    if (input.tradeName !== undefined && normalizeText(input.tradeName) !== current.nameKey) {
      if (await SupplierModel.exists({ nameKey: normalizeText(input.tradeName), _id: { $ne: current._id } }).session(session)) {
        throw conflict("DUPLICATE_NAME", "Ya existe un proveedor con ese nombre");
      }
      current.tradeName = input.tradeName;
      current.nameKey = normalizeText(input.tradeName);
    }
    if (input.contactName !== undefined) current.contactName = input.contactName;
    if (input.phone !== undefined) current.phone = phoneOrNull(input.phone);
    if (input.whatsapp !== undefined) current.whatsapp = phoneOrNull(input.whatsapp);
    if (input.address !== undefined) current.address = input.address;
    if (input.notes !== undefined) current.notes = input.notes;
    if (input.defaultLeadTimeDays !== undefined) current.defaultLeadTimeDays = input.defaultLeadTimeDays;
    if (input.active !== undefined) current.active = input.active;
    current.searchText = searchTextOf(current);
    await current.save({ session });
    const action = input.active === false && before.active ? "supplier.deactivated"
      : input.active === true && !before.active ? "supplier.activated" : "supplier.updated";
    await writeAudit(actor, { action, entity: "supplier", entityId: current._id, before, after: snapshot(current) }, session);
    return current.toObject();
  });
  return toView(supplier);
}
