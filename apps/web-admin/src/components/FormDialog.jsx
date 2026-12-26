import { Alert, Button, Dialog } from '@travel-booking/ui';

// Dialog berisi formulir dari useForm. Tidak dapat ditutup selama permintaan berjalan.
export function FormDialog({ open, onClose, title, form, children }) {
  return (
    <Dialog open={open} onClose={onClose} title={title} dismissible={!form.pending}>
      <form className="form" {...form.formProps}>
        {children}
        {form.formError && <Alert tone="bad" role="alert">{form.formError}</Alert>}
        <div className="dialog-actions">
          <Button variant="secondary" onClick={onClose} disabled={form.pending}>Batal</Button>
          <Button type="submit" loading={form.pending}>{form.pending ? 'Menyimpan…' : 'Simpan'}</Button>
        </div>
      </form>
    </Dialog>
  );
}
