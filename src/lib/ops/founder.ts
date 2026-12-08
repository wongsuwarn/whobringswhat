/**
 * The one founder check, shared by the /ops gate and the dashboard's Ops
 * link so they can't drift apart. FOUNDER_EMAIL unset means nobody is the
 * founder — fails closed.
 */
export function isFounder(email: string | null | undefined): boolean {
  const founder = process.env.FOUNDER_EMAIL?.trim().toLowerCase();
  return !!founder && !!email && email.toLowerCase() === founder;
}
