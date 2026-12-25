// Setelah kirim ditolak, fokus pindah ke isian pertama yang salah agar langsung dapat diperbaiki.
export function focusFirstError(form) {
  requestAnimationFrame(() => form?.querySelector('[aria-invalid="true"]')?.focus());
}
