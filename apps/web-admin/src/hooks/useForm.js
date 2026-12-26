import { createUseForm } from '@travel-booking/ui';
import { describeError, fieldErrors } from '../api/errors.js';

export const useForm = createUseForm({ describeError, fieldErrors });
