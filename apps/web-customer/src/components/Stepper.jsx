const STEPS = ['Kursi', 'Data', 'Bayar'];

export function Stepper({ current }) {
  return (
    <ol className="stepper" aria-label="Langkah pemesanan">
      {STEPS.map((label, i) => {
        const state = i + 1 < current ? 'done' : i + 1 === current ? 'on' : '';
        return (
          <li key={label} className={`s ${state}`.trim()} aria-current={state === 'on' ? 'step' : undefined}>
            <i>{i + 1}</i>{label}
          </li>
        );
      })}
    </ol>
  );
}
