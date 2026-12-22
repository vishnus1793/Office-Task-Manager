#!/usr/bin/env python3
"""Make email/password the default Taskflow login; passkeys secondary.
Run from the Office-Task-Manager repository root.
"""
from pathlib import Path

path = Path('frontend/src/components/auth/AuthPage.jsx')
if not path.is_file():
    raise SystemExit('Run this script from the repository root (frontend/src/components/auth/AuthPage.jsx missing).')
src = path.read_text()
if 'Other sign-in options' in src:
    print('Already updated:', path)
    raise SystemExit(0)
start = src.find("          {mode === 'login' && (\n")
end = src.find('          <form onSubmit={handleSubmit}', start)
if start == -1 or end == -1:
    raise SystemExit('AuthPage structure has changed; no changes applied.')
# Ensure we are replacing only the existing passkey-first UI.
old = src[start:end]
if 'Sign in with a Passkey' not in old or 'Password + MFA' not in old:
    raise SystemExit('Expected original sign-in UI not found; no changes applied.')
# Keep MFA challenge handling in the existing form: mandatory when enabled.
src = src[:start] + "          {mode === 'login' && ticket && (\n            <div className=\"mb-4\">\n              <h2 className=\"font-semibold text-surface-900 dark:text-white\">Two-factor verification</h2>\n              <p className=\"text-sm text-surface-500 mt-1\">Enter the verification code for your account.</p>\n            </div>\n          )}\n" + src[end:]
anchor = "          </form>\n        </div>"
if src.count(anchor) != 1:
    raise SystemExit('Could not find unique form end; no changes applied.')
extra = '''          {mode === 'login' && !ticket && (
            <div className="mt-5 pt-5 border-t border-surface-200 dark:border-surface-700">
              <p className="text-xs text-center font-semibold text-surface-500 mb-3">Other sign-in options</p>
              {passkeyOrigin ? (
                <a className="btn-secondary w-full justify-center" href={passkeyOrigin + '/login'}>
                  Sign in with a passkey
                </a>
              ) : (
                <button type="button" disabled={submitting} className="btn-secondary w-full justify-center" onClick={passkey}>
                  Sign in with a passkey
                </button>
              )}
              <p className="text-xs text-center text-surface-500 mt-3">
                Password sign-in automatically asks for an authenticator code when MFA is enabled.
              </p>
            </div>
          )}
'''
src = src.replace(anchor, '          </form>\n' + extra + '        </div>')
path.write_text(src)
print('UPDATED', path)
print('Email/password is the primary sign-in method. Passkey is secondary; existing MFA enforcement is unchanged.')
