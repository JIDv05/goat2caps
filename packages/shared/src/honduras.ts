/** Los 18 departamentos de Honduras (división política oficial). Los municipios se escriben libremente (P-26). */
export const HONDURAS_DEPARTMENTS = [
  "Atlántida", "Choluteca", "Colón", "Comayagua", "Copán", "Cortés", "El Paraíso", "Francisco Morazán",
  "Gracias a Dios", "Intibucá", "Islas de la Bahía", "La Paz", "Lempira", "Ocotepeque", "Olancho",
  "Santa Bárbara", "Valle", "Yoro"
] as const;
export type HondurasDepartment = (typeof HONDURAS_DEPARTMENTS)[number];
