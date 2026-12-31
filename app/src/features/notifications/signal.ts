/** Pekerjaan baru saja ditindaklanjuti: jumlah notifikasi perlu dibaca ulang. */
export const NOTIFICATIONS_CHANGED = "simp:notifikasi";

export function notificationsChanged(): void {
  window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED));
}
