/** Enlace para abrir un chat de WhatsApp (número con código de país, solo dígitos). */
export function whatsappLink(digits: string, message?: string): string {
  return `https://wa.me/${digits}${message ? `?text=${encodeURIComponent(message)}` : ""}`;
}
