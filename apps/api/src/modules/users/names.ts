import type { Types } from "mongoose";
import { UserModel } from "../../models/index.js";

/** Nombres de usuarios para mostrar quién hizo cada acción. */
export async function userNames(ids: ReadonlyArray<Types.ObjectId | null>): Promise<Map<string, string>> {
  const unique = Array.from(new Set(ids.filter((id): id is Types.ObjectId => id !== null).map((id) => id.toString())));
  if (unique.length === 0) return new Map();
  const users = await UserModel.find({ _id: { $in: unique } }).select("name").lean();
  return new Map(users.map((user) => [user._id.toString(), user.name]));
}
