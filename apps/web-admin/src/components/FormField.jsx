import { Icon } from '@travel-booking/ui';

// Bingkai isian untuk Select dan DateField supaya setinggi dan sebentuk dengan TextField, lengkap dengan baris galat.
export function FormField({ id, error, children }) {
  return (
    <div className="field">
      {children}
      {error && <p className="field-error tone-bad" id={`${id}-msg`}><Icon name="alert" className="sm" />{error}</p>}
    </div>
  );
}
