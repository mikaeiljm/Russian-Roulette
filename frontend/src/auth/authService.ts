import type { RecordModel } from 'pocketbase';
import { pb } from '../lib/pocketbase';

export type AppUser = RecordModel & { email: string; username: string };

export type RegistrationInput = {
  username: string;
  email: string;
  password: string;
  passwordConfirm: string;
};

export class AuthServiceError extends Error {
  constructor(message: string, readonly field?: keyof RegistrationInput | 'email') {
    super(message);
    this.name = 'AuthServiceError';
  }
}

function normalizedEmail(email: string): string {
  return email.trim().toLowerCase();
}

function validateEmail(email: string): void {
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new AuthServiceError('Enter a valid email address.', 'email');
  }
}

function serverMessage(error: unknown, operation: 'register' | 'login'): string {
  if (!error || typeof error !== 'object') return 'Unable to reach the account service. Please try again.';

  const response = error as {
    status?: number;
    message?: string;
    response?: { data?: Record<string, { message?: string }> };
    data?: { data?: Record<string, { message?: string }> };
  };
  const fieldData = response.response?.data ?? response.data?.data;
  const fieldError = fieldData && Object.entries(fieldData).find(([, value]) => value?.message);
  if (fieldError) {
    const [field, detail] = fieldError;
    if (field === 'username' && /unique|exist/i.test(detail.message || '')) return 'That username is already taken.';
    if (field === 'email' && /unique|exist/i.test(detail.message || '')) return 'An account with this email already exists.';
    return detail.message || 'Check the submitted information and try again.';
  }

  if (response.status === 400 || response.status === 401) {
    return operation === 'login' ? 'Email or password is incorrect.' : 'The account details were rejected. Check each field and try again.';
  }
  if (response.status === 0 || !response.status) return 'Unable to reach the account service. Check your connection.';
  return 'The account request could not be completed. Please try again.';
}

export async function register(input: RegistrationInput): Promise<AppUser> {
  const username = input.username.trim();
  const email = normalizedEmail(input.email);

  if (!/^[A-Za-z0-9_]{3,24}$/.test(username)) {
    throw new AuthServiceError('Use 3–24 letters, numbers, or underscores.', 'username');
  }
  validateEmail(email);
  if (input.password.length < 8 || input.password.length > 72) {
    throw new AuthServiceError('Password must be between 8 and 72 characters.', 'password');
  }
  if (input.password !== input.passwordConfirm) {
    throw new AuthServiceError('Passwords do not match.', 'passwordConfirm');
  }

  try {
    await pb.collection('users').create({
      username,
      email,
      password: input.password,
      passwordConfirm: input.passwordConfirm,
    });
  } catch (error) {
    throw new AuthServiceError(serverMessage(error, 'register'));
  }

  try {
    const auth = await pb.collection('users').authWithPassword(email, input.password);
    return auth.record as AppUser;
  } catch {
    throw new AuthServiceError('Your account was created, but sign-in did not complete. Please log in.');
  }
}

export async function login(emailInput: string, password: string): Promise<AppUser> {
  const email = normalizedEmail(emailInput);
  validateEmail(email);
  if (!password) throw new AuthServiceError('Enter your password.', 'password');

  try {
    const auth = await pb.collection('users').authWithPassword(email, password);
    return auth.record as AppUser;
  } catch (error) {
    throw new AuthServiceError(serverMessage(error, 'login'));
  }
}

let sessionRestore: Promise<AppUser | null> | null = null;

export function restoreSession(): Promise<AppUser | null> {
  if (sessionRestore) return sessionRestore;
  sessionRestore = restoreSessionOnce().finally(() => { sessionRestore = null; });
  return sessionRestore;
}

async function restoreSessionOnce(): Promise<AppUser | null> {
  if (!pb.authStore.token) {
    pb.authStore.clear();
    return null;
  }

  try {
    const auth = await pb.collection('users').authRefresh();
    return auth.record as AppUser;
  } catch (error) {
    const status = error && typeof error === 'object' && 'status' in error
      ? Number((error as { status?: number }).status)
      : 0;
    if ((status === 0 || status >= 500) && pb.authStore.isValid && pb.authStore.record) {
      return pb.authStore.record as AppUser;
    }
    pb.authStore.clear();
    return null;
  }
}

export function logout(): void {
  pb.authStore.clear();
}
