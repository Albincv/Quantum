import { LOUNGE } from "./data";

/** A chat with the lounge, with the first message written. */
export const messageLounge = (text: string) => `${LOUNGE.whatsapp}?text=${encodeURIComponent(text)}`;

/** A chat with a customer. Numbers are kept as they were typed at sign-up, and WhatsApp
 *  needs the country code: ten digits are an Indian mobile without its 91. */
export function messageCustomer(phone: string, text: string) {
  const digits = phone.replace(/\D/g, "").replace(/^0+/, "");
  return `https://wa.me/${digits.length === 10 ? `91${digits}` : digits}?text=${encodeURIComponent(text)}`;
}
