#!/usr/bin/env python3
"""Apply Taskflow login redesign without modifying unrelated application features."""
from pathlib import Path
here = Path(__file__).resolve().parent
root = here.parent if here.name == 'taskflow_login_refresh' else here
assets = root / 'taskflow_login_refresh'
if not assets.is_dir():
    raise SystemExit('Keep the taskflow_login_refresh folder beside apply.py and retry.')
for src, dst in [
    ('AuthPage.jsx','frontend/src/components/auth/AuthPage.jsx'),
    ('auth-refresh.css','frontend/src/components/auth/auth-refresh.css'),
    ('create-admin.js','backend/scripts/create-admin.js'),
]:
    output = root / dst
    if not output.parent.is_dir():
        if dst.startswith('backend/scripts/') and (root / 'backend/models/User.js').exists():
            output.parent.mkdir(parents=True, exist_ok=True)
        else:
            raise SystemExit(f'Missing directory {output.parent}; run this at the Taskflow repository root')
    output.write_bytes((assets / src).read_bytes())
    print(f'UPDATED {dst}')
print('Done. Run npm --prefix frontend run build && docker compose up -d --build frontend')
