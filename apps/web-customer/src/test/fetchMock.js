import { loginData as makeLoginData } from '@travel-booking/ui/testing';

export { fail, jsonResponse, mockFetch, ok } from '@travel-booking/ui/testing';
export const CUSTOMER = { id: 'u1', email: 'a@example.test', full_name: 'Budi Santoso', phone: null, role: 'CUSTOMER', status: 'ACTIVE' };
export const loginData = (user = CUSTOMER) => makeLoginData(user);
