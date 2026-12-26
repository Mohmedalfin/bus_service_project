import { IconButton } from '@travel-booking/ui';

export function RowCounter({ rows, max, onChange }) {
  return (
    <div className="counter" role="group" aria-label="Jumlah baris kursi">
      <span className="muted" aria-hidden="true">Baris</span>
      <IconButton icon="minus" label="Kurangi baris" tip="top" disabled={rows <= 1} onClick={() => onChange(rows - 1)} />
      <output aria-label={`${rows} baris`}>{rows}</output>
      <IconButton icon="plus" label="Tambah baris" tip="top" disabled={rows >= max} onClick={() => onChange(rows + 1)} />
    </div>
  );
}
