import { normalizePhone, normalizeText, type CustomerView, type Page } from "@goat2caps/shared";
import type { Types } from "mongoose";
import { inTransaction } from "../../database/transaction.js";
import { conflict, notFound } from "../../errors/app-error.js";
import { CustomerModel, type CustomerRecord } from "../../models/index.js";
import { writeAudit, type Actor } from "../../services/audit.js";
import { nextCode } from "../../services/counters.js";
import { escapeRegex } from "../query.js";

export interface CustomerInput {
  name?: string | undefined;
  phone?: string | undefined;
  whatsapp?: string | undefined;
  department?: string | null | undefined;
  municipality?: string | undefined;
  address?: string | undefined;
  notes?: string | undefined;
  active?: boolean | undefined;
  confirmDuplicatePhone?: boolean | undefined;
}

type CustomerDoc = CustomerRecord & { _id: Types.ObjectId };

function toView(customer: CustomerDoc): CustomerView {
  return {
    id: customer._id.toString(),
    code: customer.code,
    name: customer.name,
    phone: customer.phone,
    whatsapp: customer.whatsapp,
    department: customer.department,
    municipality: customer.municipality,
    address: customer.address,
    notes: customer.notes,
    active: customer.active,
    createdAt: customer.createdAt.toISOString(),
    updatedAt: customer.updatedAt.toISOString()
  };
}

function snapshot(customer: CustomerDoc) {
  const { code, name, phone, whatsapp, department, municipality, address, active } = customer;
  return { code, name, phone, whatsapp, department, municipality, address, active };
}

const searchTextOf = (customer: Pick<CustomerRecord, "name" | "code" | "phone" | "whatsapp" | "municipality">) =>
  normalizeText([customer.name, customer.code, customer.phone, customer.whatsapp, customer.municipality].filter(Boolean).join(" "));

/**
 * Un teléfono ya usado por otro cliente no se acepta en silencio: puede ser la misma persona
 * registrada dos veces. El administrador decide (P-13): confirma o usa el cliente existente.
 */
async function assertPhoneFree(phone: string, confirm: boolean | undefined, excludeId?: Types.ObjectId) {
  if (confirm) return;
  const existing = await CustomerModel.findOne({ phone, ...(excludeId ? { _id: { $ne: excludeId } } : {}) }).select("code name").lean();
  if (existing) {
    throw conflict("DUPLICATE_PHONE", `El teléfono ya pertenece a ${existing.name} (${existing.code})`, {
      customerId: existing._id.toString(), code: existing.code, name: existing.name
    });
  }
}

export async function listCustomers(query: {
  page: number; limit: number; q?: string | undefined; department?: string | undefined; active?: "true" | "false" | undefined;
}): Promise<Page<CustomerView>> {
  const filter: Record<string, unknown> = {};
  if (query.q) {
    const digits = query.q.replace(/\D/g, "");
    const text = new RegExp(escapeRegex(normalizeText(query.q)));
    // Un número escrito con guiones o sin código de país también encuentra al cliente.
    filter.$or = digits.length >= 4 ? [{ searchText: text }, { phone: new RegExp(escapeRegex(digits)) }] : [{ searchText: text }];
  }
  if (query.department) filter.department = query.department;
  if (query.active) filter.active = query.active === "true";
  const [items, total] = await Promise.all([
    CustomerModel.find(filter).sort({ name: 1, _id: 1 }).skip((query.page - 1) * query.limit).limit(query.limit).lean(),
    CustomerModel.countDocuments(filter)
  ]);
  return { items: items.map(toView), page: query.page, limit: query.limit, total };
}

export async function getCustomer(id: string): Promise<CustomerView> {
  const customer = await CustomerModel.findById(id).lean();
  if (!customer) throw notFound("El cliente no existe");
  return toView(customer);
}

export async function createCustomer(input: CustomerInput & { name: string; phone: string }, actor: Actor): Promise<CustomerView> {
  const phone = normalizePhone(input.phone);
  await assertPhoneFree(phone, input.confirmDuplicatePhone);
  const customer = await inTransaction(async (session) => {
    const data = {
      code: await nextCode("CLI", { session }),
      name: input.name,
      phone,
      whatsapp: input.whatsapp ? normalizePhone(input.whatsapp) : null,
      department: input.department ?? null,
      municipality: input.municipality ?? "",
      address: input.address ?? "",
      notes: input.notes ?? "",
      active: true,
      createdBy: actor.userId
    };
    const [created] = await CustomerModel.create([{ ...data, searchText: searchTextOf(data) }], { session });
    if (!created) throw new Error("Customer was not created");
    await writeAudit(actor, { action: "customer.created", entity: "customer", entityId: created._id, after: snapshot(created) }, session);
    return created.toObject();
  });
  return toView(customer);
}

export async function updateCustomer(id: string, input: CustomerInput, actor: Actor): Promise<CustomerView> {
  const customer = await inTransaction(async (session) => {
    const current = await CustomerModel.findById(id).session(session);
    if (!current) throw notFound("El cliente no existe");
    const before = snapshot(current);
    if (input.phone !== undefined) {
      const phone = normalizePhone(input.phone);
      if (phone !== current.phone) await assertPhoneFree(phone, input.confirmDuplicatePhone, current._id);
      current.phone = phone;
    }
    if (input.name !== undefined) current.name = input.name;
    if (input.whatsapp !== undefined) current.whatsapp = input.whatsapp ? normalizePhone(input.whatsapp) : null;
    if (input.department !== undefined) current.department = input.department;
    if (input.municipality !== undefined) current.municipality = input.municipality;
    if (input.address !== undefined) current.address = input.address;
    if (input.notes !== undefined) current.notes = input.notes;
    if (input.active !== undefined) current.active = input.active;
    current.searchText = searchTextOf(current);
    await current.save({ session });
    const action = input.active === false && before.active ? "customer.deactivated"
      : input.active === true && !before.active ? "customer.activated" : "customer.updated";
    await writeAudit(actor, { action, entity: "customer", entityId: current._id, before, after: snapshot(current) }, session);
    return current.toObject();
  });
  return toView(customer);
}
