"""Privately enter and install this game's dedicated OpenAI key over SSH.

The key is read from the terminal without echo, then sent only through SSH
stdin. It is never included in shell history, command arguments or output.
Existing credentials are never overwritten.
"""

import argparse
import getpass
import shlex
import subprocess
import sys


REMOTE_INSTALL = r'''
import os, sys
from pathlib import Path

directory = Path('/opt/ro-game-guide/secrets')
target = directory / 'model-api-key'
if target.exists() or target.is_symlink():
    sys.exit('Dedicated key already exists; refusing to overwrite it.')
key = sys.stdin.buffer.read(4097).strip()
if not 20 <= len(key) <= 4096 or any(char in b' \t\r\n' for char in key):
    sys.exit('Invalid or empty dedicated key; no credential was written.')
directory.mkdir(mode=0o700, parents=True, exist_ok=True)
fd = os.open(target, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
try:
    with os.fdopen(fd, 'wb') as output:
        output.write(key + b'\n')
        output.flush()
        os.fchown(output.fileno(), 1000, 1000)
        os.fchmod(output.fileno(), 0o400)
        os.fsync(output.fileno())
except BaseException:
    target.unlink(missing_ok=True)
    raise
print('Dedicated key installed: /opt/ro-game-guide/secrets/model-api-key (UID 1000, mode 0400).')
'''


def main():
    parser = argparse.ArgumentParser(description='隱藏輸入專用 OpenAI API key，透過 SSH 安裝到聊天主機；不覆寫既有金鑰。')
    parser.add_argument('--host', default='xai-dating-prod', help='SSH 設定名稱，預設 xai-dating-prod')
    parser.add_argument('--hostname', default='178.105.116.16', help='聊天主機位址')
    args = parser.parse_args()
    if not sys.stdin.isatty():
        parser.exit(1, '請在 Mac 的終端機直接執行，才能隱藏輸入；不要將 key 貼到指令或對話。\n')
    try:
        key = getpass.getpass('請貼上這個遊戲專用的 OpenAI API key（輸入不會顯示），再按 Enter：').strip()
        if not 20 <= len(key) <= 4096 or any(char.isspace() for char in key):
            parser.exit(1, '金鑰為空或格式不正確，沒有寫入任何憑證。\n')
        ssh = ['ssh', '-o', f'Hostname={args.hostname}', '-o', 'BatchMode=yes',
               '-o', 'ConnectTimeout=10', '-o', 'StrictHostKeyChecking=yes', args.host,
               'python3', '-c', shlex.quote(REMOTE_INSTALL)]
        result = subprocess.run(ssh, input=key.encode('utf-8'), stdout=subprocess.PIPE,
                                stderr=subprocess.PIPE, timeout=40, check=False)
        del key
        if result.returncode:
            message = result.stderr.decode('utf-8', errors='replace')
            if 'Dedicated key already exists' in message:
                parser.exit(1, '主機已有專用金鑰，未覆寫。請告訴 Codex 檢查既有專用檔案。\n')
            parser.exit(1, '安裝失敗；請確認 SSH 連線與主機權限。不要將金鑰貼到對話中。\n')
        print('專用金鑰已安全放到聊天主機。沒有啟用或重啟任何服務。請回到對話告訴 Codex「已放好」。')
    except (KeyboardInterrupt, EOFError):
        parser.exit(1, '\n已取消。\n')
    except (OSError, subprocess.TimeoutExpired):
        parser.exit(1, '無法完成 SSH 安裝；請告訴 Codex 檢查連線。\n')


if __name__ == '__main__':
    main()
