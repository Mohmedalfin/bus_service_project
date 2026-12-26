import { useRef, useState } from 'react';
import { focusFirstError } from '../lib/focusFirstError.js';
import { onlyErrors } from '../lib/validators.js';

/**
 * Formulir aplikasi dengan pesan galat milik aplikasinya: pemeriksaan di klien, kirim sekali, lalu galat server dipasang pada isiannya atau di bawah formulir.
 * checks: { isian: (nilai, semuaIsian) => pesan | null }. codeFields: kode galat -> isian yang menyebabkannya.
 */
export const createUseForm = ({ describeError, fieldErrors }) => function useForm({ initial, checks, codeFields = {}, onSubmit }) {
  const ref = useRef(null);
  const [fields, setFields] = useState(initial);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [pending, setPending] = useState(false);

  const setField = (name, value) => setFields((prev) => ({ ...prev, [name]: value }));

  // Mengganti beberapa isian sekaligus; pesan galat lamanya tidak berlaku lagi untuk nilai baru.
  const setValues = (values) => {
    setFields((prev) => ({ ...prev, ...values }));
    setErrors((prev) => Object.fromEntries(Object.entries(prev).filter(([name]) => !(name in values))));
  };

  const bind = (name) => ({
    name,
    value: fields[name],
    error: errors[name],
    onChange: ({ target: { value } }) => {
      setField(name, value);
      if (errors[name] && !checks[name]?.(value, fields)) {
        setErrors((prev) => ({ ...prev, [name]: undefined }));
      }
    },
    onBlur: () => { if (fields[name]) { setErrors((prev) => ({ ...prev, [name]: checks[name]?.(fields[name], fields) || undefined })); } }
  });

  function show(found) {
    setErrors(found);
    if (Object.keys(found).length > 0) {
      focusFirstError(ref.current);
      return true;
    }
    return false;
  }

  async function submit(event) {
    event.preventDefault();
    if (pending) {
      return;
    }
    setFormError(null);
    if (show(onlyErrors(Object.fromEntries(Object.entries(checks).map(([name, check]) => [name, check(fields[name], fields)]))))) {
      return;
    }
    setPending(true);
    try {
      await onSubmit(fields);
    } catch (error) {
      const owner = codeFields[error.code];
      const known = Object.entries(owner ? { [owner]: describeError(error) } : fieldErrors(error)).filter(([name]) => name in fields);
      if (!show(Object.fromEntries(known))) {
        setFormError(describeError(error));
      }
    } finally {
      setPending(false);
    }
  }

  return { fields, setField, setValues, bind, pending, formError, formProps: { ref, onSubmit: submit, noValidate: true } };
};
