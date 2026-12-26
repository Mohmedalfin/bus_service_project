import { Button, StateMessage } from '@travel-booking/ui';
import { describeError } from '../api/errors.js';

// Sebagian layar gagal dimuat: bagian lain tetap dapat dipakai.
export function PanelFailure({ title, error, reload, headingLevel = 'h3' }) {
  return <StateMessage icon="alert" headingLevel={headingLevel} title={title} action={<Button variant="secondary" size="sm" onClick={reload}>Coba Lagi</Button>}>{describeError(error)}</StateMessage>;
}
