import { Button } from '@travel-booking/ui';

export function PageHead({ title, action, onAction }) {
  return (
    <div className="head">
      <h1 className="title page-title"><b>{title}</b></h1>
      <Button icon="plus" onClick={onAction}>{action}</Button>
    </div>
  );
}
