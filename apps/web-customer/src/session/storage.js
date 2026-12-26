import { createSessionStore } from '@travel-booking/ui';

export const { saveSession, loadSession, clearSession } = createSessionStore('tb.session.v1');
