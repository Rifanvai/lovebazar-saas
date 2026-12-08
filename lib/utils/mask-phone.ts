/**
 * Mask a Bangladeshi mobile number for locked orders.
 * "01712345890" -> "01712-***890" (first 5 digits, ***, last 3 digits).
 * Returns the input unchanged when it is too short to mask safely.
 */
export function maskPhone(phone: string | null | undefined): string {
  if (!phone) return "";
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 8) return phone;
  return `${digits.slice(0, 5)}-***${digits.slice(-3)}`;
}
