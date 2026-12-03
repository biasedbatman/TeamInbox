// The demo provisions these identifiers out of band. This mapping makes no
// claim about ownership of a telephone number and does not send SMS.
export function demoLoginEmail(identifier: string): string | null {
  const phone = identifier.trim().replace(/[\s()-]/g, '')
  const international = /^[6-9]\d{9}$/.test(phone) ? `+91${phone}` : phone
  if (!/^\+[1-9]\d{7,14}$/.test(international)) return null
  return `${international.slice(1)}@login.teaminbox.example`
}
