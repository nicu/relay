// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { refusal, SECRET_GLOBS, SECRET_PATHSPECS } from '../confine';

vi.mock('electron', () => {
  throw new Error('Confining paths needs no Electron.');
});

describe('secret files the Assistant never touches', () => {
  it.each([
    'deploy/.kube/config',
    'kubeconfig',
    'keys/server.ppk',
    '.ssh2/id_dsa',
    'id_ecdsa.pub',
    '.pypirc',
    'app/.yarnrc.yml',
    '.vault-token',
    '.s3cfg',
    '.boto',
    'home/.gem/credentials',
    'backup/secrets.gpg',
    'secring.asc',
    'tls/site.key',
    '.terraformrc',
    'credentials.tfrc.json',
    '.git-credentials',
    '_netrc',
    'ci/.docker/config.json',
  ])('refuses %s', (rel) => {
    expect(refusal(rel)).toBe('may hold secrets');
  });

  it.each(['src/config.ts', 'k8s/config', 'docs/kubeconfig.md', 'yarnrc.yml'])(
    'reads %s',
    (rel) => {
      expect(refusal(rel)).toBeNull();
    },
  );

  it('leaves the same files out of git and ripgrep', () => {
    for (const glob of ['**/.kube/config', '**/*.ppk', '**/.vault-token']) {
      expect(SECRET_PATHSPECS).toContain(`:(exclude,glob,icase)${glob}`);
    }
    for (const glob of ['!**/.kube/config', '!*.ppk', '!.vault-token']) {
      expect(SECRET_GLOBS).toContain(glob);
    }
  });
});
