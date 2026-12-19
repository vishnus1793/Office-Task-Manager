import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import { startAuthentication } from '@simplewebauthn/browser';
import api from '../../api/axios';
import AuthPage from './AuthPage';

const mockLogin = jest.fn();
const mockComplete = jest.fn();
const mockNavigate = jest.fn();
jest.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ login: mockLogin, completeLogin: mockComplete }),
}));
jest.mock('react-router-dom', () => ({ useNavigate: () => mockNavigate }));
jest.mock('../../api/axios', () => ({ post: jest.fn() }));
jest.mock('@simplewebauthn/browser', () => ({ startAuthentication: jest.fn() }));

let container, root;
beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(<AuthPage />));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  delete global.IS_REACT_ACT_ENVIRONMENT;
});

const click = text => act(async () => {
  [...container.querySelectorAll('button')].find(button => button.textContent.includes(text)).click();
});

const passwordLogin = async result => {
  mockLogin.mockResolvedValue(result);
  act(() => {
    Simulate.change(container.querySelector('[type=email]'), { target: { value: 'a@example.org' } });
  });
  act(() => {
    Simulate.change(container.querySelector('[type=password]'), { target: { value: 'example1' } });
  });
  await act(async () => { container.querySelector('button[type=submit]').click(); });
};

test('passkey bypasses the password form', async () => {
  api.post.mockResolvedValueOnce({ data: { options: {}, ticket: 'pk' } })
    .mockResolvedValueOnce({ data: { token: 'session' } });
  startAuthentication.mockResolvedValue({ id: 'credential' });
  await click('Passkey');
  expect(mockLogin).not.toHaveBeenCalled();
  expect(api.post).toHaveBeenLastCalledWith('/auth/passkey/login/verify', {
    ticket: 'pk', response: { id: 'credential' },
  });
  expect(mockComplete).toHaveBeenCalledWith({ token: 'session' });
});

test('password login without MFA goes directly to the dashboard', async () => {
  await passwordLogin({ token: 'session' });
  expect(mockLogin).toHaveBeenCalledWith('a@example.org', 'example1');
  expect(mockNavigate).toHaveBeenCalledWith('/dashboard');
});

test.each(['012345', 'abcdef01'.repeat(4)])('verifies %s with the pending ticket', async code => {
  await passwordLogin({ mfaRequired: true, ticket: 'pending' });
  expect(mockNavigate).not.toHaveBeenCalled();
  if (code.length > 6) await click('Use a recovery code');
  const input = container.querySelector('#factor');
  act(() => Simulate.change(input, { target: { value: '12345' } }));
  expect(input.checkValidity()).toBe(false);
  act(() => Simulate.change(input, { target: { value: code } }));
  expect(input.checkValidity()).toBe(true);
  api.post.mockResolvedValue({ data: { token: 'session' } });
  await click('Verify');
  expect(api.post).toHaveBeenCalledWith('/auth/mfa/login', { ticket: 'pending', code });
  expect(mockComplete).toHaveBeenCalledWith({ token: 'session' });
});

test('offers the configured passkey origin before opening WebAuthn', async () => {
  api.post.mockResolvedValueOnce({ data: { passkeyOrigin: 'https://tasks.example.org' } });
  await click('Passkey');
  expect(startAuthentication).not.toHaveBeenCalled();
  expect(container.querySelector('a').href).toBe('https://tasks.example.org/login');
});
