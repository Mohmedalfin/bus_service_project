import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { Button } from './Button.jsx';
import { CityField } from './CityField.jsx';
import { DateField } from './DateField.jsx';
import { ConfirmDialog, Dialog } from './Dialog.jsx';
import { Select } from './Select.jsx';
import { TextField } from './TextField.jsx';
import { MotionProvider } from '../../motion/MotionProvider.jsx';
import { mockMatchMedia } from '../../test/matchMedia.js';

// <main tabindex="-1"> meniru AppShell: klik pada area tak-terfokus memindah fokus ke sana.
const show = (ui, { wide = false } = {}) => {
  mockMatchMedia(true, { wide });
  return render(<MemoryRouter><MotionProvider><main tabIndex={-1}>{ui}<button type="button">luar</button></main></MotionProvider></MemoryRouter>);
};

describe('Button', () => {
  it('loading: tidak dapat ditekan dan diumumkan sibuk', async () => {
    const onClick = vi.fn();
    show(<Button loading onClick={onClick}>Simpan</Button>);
    const b = screen.getByRole('button', { name: 'Simpan' });
    expect(b).toHaveAttribute('aria-busy', 'true');
    await userEvent.setup().click(b);
    expect(onClick).not.toHaveBeenCalled();
  });
  it('tautan nonaktif tidak dirender sebagai tautan', () => {
    show(<Button to="/x" disabled>Pilih</Button>);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pilih' })).toBeDisabled();
  });
});

const PAX = [1, 2, 3].map((n) => ({ value: n, label: `${n} orang` }));
function SelectDemo({ onChange }) {
  const [v, setV] = useState(1);
  return <Select label="Penumpang" value={v} options={PAX} onChange={(x) => { setV(x); onChange?.(x); }} />;
}

describe('Select', () => {
  it('memilih dengan mouse walau fokus dapat jatuh ke <main> (regresi: panel menutup sebelum klik)', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    show(<SelectDemo onChange={onChange} />);
    await user.click(screen.getByRole('combobox', { name: /Penumpang/ }));
    await user.click(screen.getByRole('option', { name: '3 orang' }));
    expect(onChange).toHaveBeenCalledWith(3);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Penumpang 3 orang' })).toHaveFocus();
  });
  it('keyboard: panah + Enter memilih, Escape membatalkan, huruf melompat', async () => {
    const user = userEvent.setup();
    show(<SelectDemo />);
    await user.tab();
    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(screen.getByRole('combobox')).toHaveAttribute('aria-activedescendant', screen.getByRole('option', { name: '2 orang' }).id);
    await user.keyboard('{Enter}');
    expect(screen.getByRole('combobox')).toHaveAccessibleName('Penumpang 2 orang');
    await user.keyboard('{ArrowDown}{End}{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(screen.getByRole('combobox')).toHaveAccessibleName('Penumpang 2 orang');
    await user.keyboard('3{Enter}');
    expect(screen.getByRole('combobox')).toHaveAccessibleName('Penumpang 3 orang');
  });
  it('menutup saat klik di luar', async () => {
    const user = userEvent.setup();
    show(<SelectDemo />);
    await user.click(screen.getByRole('combobox'));
    await user.click(screen.getByRole('button', { name: 'luar' }));
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });
});

function CityDemo() {
  const [v, setV] = useState('');
  return <CityField label="Asal" name="origin" icon="dot" cities={['Surabaya', 'Malang', 'Semarang']} value={v} onChange={setV} />;
}
describe('CityField', () => {
  it('menyaring saran, memilih lewat keyboard, dan tetap menerima kota di luar saran', async () => {
    const user = userEvent.setup();
    show(<CityDemo />);
    const input = screen.getByRole('combobox', { name: 'Asal' });
    await user.type(input, 'ma');
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Malang', 'Semarang']);
    await user.keyboard('{ArrowDown}{Enter}');
    expect(input).toHaveValue('Malang');
    await user.clear(input);
    await user.type(input, 'Banyuwangi');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(input).toHaveValue('Banyuwangi');
  });
});

function DateDemo() {
  const [v, setV] = useState('2026-12-26');
  return <DateField label="Berangkat" value={v} min="2026-12-26" today="2026-12-26" onChange={setV} />;
}
describe('DateField', () => {
  it.each([['lembar bawah (ponsel)', false], ['popover (layar lebar)', true]])('%s: keyboard, tanggal lampau nonaktif, fokus kembali ke pemicu', async (_n, wide) => {
    const user = userEvent.setup();
    show(<DateDemo />, { wide });
    await user.click(screen.getByRole('button', { name: /Berangkat/ }));
    expect(screen.getByRole('button', { name: 'Sab, 26 Des 2026' })).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Jum, 25 Des 2026' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Bulan sebelumnya' })).toBeDisabled();
    await user.keyboard('{ArrowUp}'); // tidak dapat melewati batas minimum
    expect(screen.getByRole('button', { name: 'Sab, 26 Des 2026' })).toHaveFocus();
    await user.keyboard('{ArrowDown}'); // 2 Januari, bulan ikut berganti
    expect(screen.getByRole('button', { name: 'Sab, 2 Jan 2027' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Berangkat\s?Sab, 2 Jan 2027$/ })).toHaveFocus();
  });
  it('Escape menutup lembar tanpa mengubah tanggal dan mengembalikan fokus (regresi)', async () => {
    const user = userEvent.setup();
    show(<DateDemo />);
    const trigger = screen.getByRole('button', { name: /Berangkat/ });
    await user.click(trigger);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAccessibleName(/^Berangkat\s?Sab, 26 Des 2026$/);
  });
});

function DialogDemo({ busy }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>buka</button>
      {busy === undefined
        ? <Dialog open={open} onClose={() => setOpen(false)} title="Judul"><button type="button">isi</button></Dialog>
        : <ConfirmDialog open={open} onClose={() => setOpen(false)} onConfirm={() => {}} title="Yakin?" confirmLabel="Ya" busyLabel="Memproses…" busy={busy}>Teks</ConfirmDialog>}
    </>
  );
}
describe('Dialog', () => {
  it('mengunci fokus dan gulir, lalu mengembalikan keduanya saat ditutup', async () => {
    const user = userEvent.setup();
    show(<DialogDemo />);
    await user.click(screen.getByRole('button', { name: 'buka' }));
    const dialog = screen.getByRole('dialog', { name: 'Judul' });
    expect(document.documentElement).toHaveClass('scroll-locked');
    for (let i = 0; i < 4; i += 1) {
      await user.tab();
      expect(dialog).toContainElement(document.activeElement);
    }
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.documentElement).not.toHaveClass('scroll-locked');
    expect(screen.getByRole('button', { name: 'buka' })).toHaveFocus();
  });
  it('konfirmasi yang sedang diproses tidak dapat ditutup', async () => {
    const user = userEvent.setup();
    show(<DialogDemo busy />);
    await user.click(screen.getByRole('button', { name: 'buka' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Yakin?' });
    await user.keyboard('{Escape}');
    expect(dialog).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Batal' })).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: 'Memproses…' })).toHaveAttribute('aria-busy', 'true');
  });
});

describe('TextField', () => {
  it('galat menggantikan petunjuk dan terhubung ke isian', () => {
    const { rerender } = render(<TextField id="x" label="Email" hint="Petunjuk" />);
    const input = screen.getByLabelText('Email');
    expect(input).toHaveAccessibleDescription('Petunjuk');
    rerender(<TextField id="x" label="Email" hint="Petunjuk" error="Salah" />);
    expect(input).toHaveAccessibleDescription('Salah');
    expect(input).toHaveAttribute('aria-invalid', 'true');
  });
});
