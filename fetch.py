"""Load exactly one authenticated release from a private repository using its read-only deployment key."""
import os,re,subprocess,tempfile,hashlib,shutil
from pathlib import Path
os.umask(0o077)
repo=os.environ.pop('APP_REPO')
rev=os.environ.pop('APP_REV')
digest=os.environ.pop('BOOT_SHA256')
assert re.fullmatch(r'[\w-]+/[\w-]+',repo)
assert re.fullmatch('[0-9a-f]{40}',rev)
temp=Path(tempfile.mkdtemp())
app=Path(tempfile.mkdtemp())
try:
    known=temp/'known'
    known.write_text('[ssh.github.com]:443 ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl\n')
    key=temp/'read'
    key.write_bytes(Path('/etc/secrets/release_key').read_bytes())
    key.chmod(0o600)
    env={'HOME':str(temp),'PATH':'/usr/bin:/bin','GIT_SSH_COMMAND':f'ssh -F /dev/null -i {key} -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=18 -o UserKnownHostsFile={known} -o StrictHostKeyChecking=yes -o HostKeyAlgorithms=ssh-ed25519'}
    subprocess.run(['git','init','-q'],env=env,cwd=temp,check=True)
    subprocess.run(['git','fetch','-q','--no-tags','--depth=1','ssh://git@ssh.github.com:443/'+repo+'.git',rev],env=env,cwd=temp,check=True,timeout=90)
    for f in ['boot.py','payload.bin']:
        with (app/f).open('wb') as output:
            subprocess.run(['git','show',rev+':'+f],env=env,cwd=temp,stdout=output,check=True)
    if hashlib.sha256((app/'boot.py').read_bytes()).hexdigest()!=digest:raise RuntimeError('release mismatch')
finally:
    shutil.rmtree(temp,ignore_errors=True)
os.environ['CFD_AUTH']=Path('/etc/secrets/auth_key').read_text().strip()
os.environ['PACKAGE_KEY']=Path('/etc/secrets/package_key').read_text().strip()
os.chdir(app)
os.execv('/usr/bin/python3',['python3','-u','boot.py'])

