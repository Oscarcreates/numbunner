/** Support on WhatsApp: +234 702 509 7100. */
export const SUPPORT_WHATSAPP = "2347025097100";

export function whatsappLink(text = "Hi Numbunner, I need help with ") {
  return `https://wa.me/${SUPPORT_WHATSAPP}?text=${encodeURIComponent(text)}`;
}
