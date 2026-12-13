/** A role requires a verified active Authorized Writers row, never a claimed form role. */
export function isEditorId(registrationId: string | null | undefined) {
 return /^ED-\d{6}$/i.test(registrationId?.trim() || '');
}
