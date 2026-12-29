import { assert, test } from 'orca/testing'
import {
  discoverLogins,
  hostEnvVarName,
  matchHostToLogins,
  parseGitRemoteUrl,
  parseOrcaProjectId,
  parseTeaConfig,
  selectLogin,
  teaConfigPaths
} from './tea-auth'

test('computes OS-specific tea config paths without duplicates', () => {
  assert.deepEqual(teaConfigPaths('darwin', { XDG_CONFIG_HOME: '/x' }, '/Users/a'), [
    '/Users/a/Library/Application Support/tea/config.yml',
    '/x/tea/config.yml',
    '/Users/a/.config/tea/config.yml'
  ])
  assert.deepEqual(teaConfigPaths('win32', { APPDATA: 'C:\\AppData' }, 'C:\\Users\\a'), [
    'C:\\AppData/tea/config.yml',
    'C:\\Users\\a/.config/tea/config.yml'
  ])
  assert.deepEqual(teaConfigPaths('linux', { XDG_CONFIG_HOME: '/home/a/.config' }, '/home/a'), [
    '/home/a/.config/tea/config.yml'
  ])
})

test('parses tea config YAML entries and ignores non-https URLs', () => {
  const yaml = [
    '# comment',
    'logins:',
    '  - name: work',
    '    url: "https://git.corp.example.com/"',
    '    token: \'tok_abc\'',
    '    default: true',
    '    ssh_host: ssh.git.corp.example.com',
    '    user: alice',
    '  - name: insecure',
    '    url: http://plain.example.com',
    '    token: tok_bad',
    '  - name: second',
    '    url: https://code.example.com',
    '    token: tok_two',
    'preferences:',
    '  editor: false'
  ].join('\n')
  const entries = parseTeaConfig(yaml)
  assert.equal(entries.length, 2)
  assert.deepEqual(entries[0], {
    name: 'work',
    url: 'https://git.corp.example.com',
    token: 'tok_abc',
    user: 'alice',
    sshHost: 'ssh.git.corp.example.com',
    isDefault: true
  })
  assert.equal(entries[1].name, 'second')
  assert.equal(entries[1].isDefault, false)
})

test('discovers logins with env override, GITEA_URL fallback, and manual fallback', async () => {
  const yaml = `logins:\n  - name: work\n    url: https://git.corp.test\n    token: tea_tok\n    user: alice\n    default: true\n`
  assert.equal(hostEnvVarName('git.corp.test'), 'GITEA_TOKEN_GIT_CORP_TEST')

  const result = await discoverLogins({
    configPaths: ['/fake/config.yml'],
    readFileFn: async () => yaml,
    env: {
      GITEA_TOKEN_GIT_CORP_TEST: 'env_override',
      GITEA_URL: 'https://extra.test',
      GITEA_TOKEN: 'extra_tok'
    },
    manual: { url: 'https://manual.test', login: 'bob', token: 'manual_tok' }
  })

  assert.equal(result.logins.length, 3)
  assert.deepEqual(
    result.logins.map((l) => [l.name, l.url, l.source, l.token]),
    [
      ['work', 'https://git.corp.test', 'env', 'env_override'],
      ['extra.test', 'https://extra.test', 'env', 'extra_tok'],
      ['manual:manual.test', 'https://manual.test', 'manual', 'manual_tok']
    ]
  )
  assert.equal(selectLogin(result.logins, 'extra.test')?.url, 'https://extra.test')
  assert.equal(selectLogin(result.logins, '')?.name, 'work')
})

test('parses Orca projectIds and git remote URLs safely', () => {
  assert.deepEqual(parseOrcaProjectId('git:git.dev.example.com/acme/demo-service'), {
    host: 'git.dev.example.com',
    repo: 'acme/demo-service'
  })
  assert.equal(parseOrcaProjectId('folder:/tmp/abc'), null)
  assert.deepEqual(parseGitRemoteUrl('git@git.example.com:team/sub/repo.git'), {
    host: 'git.example.com',
    repo: 'sub/repo'
  })
  assert.deepEqual(parseGitRemoteUrl('ssh://git@git.example.com:2222/org/app.git'), {
    host: 'git.example.com',
    repo: 'org/app'
  })
  assert.deepEqual(parseGitRemoteUrl('https://git.example.com/org/app.git'), {
    host: 'git.example.com',
    repo: 'org/app'
  })
  assert.equal(parseGitRemoteUrl('git@bad.test:../secret.git'), null)

  const matched = matchHostToLogins('ssh.git.example.com', [
    {
      name: 'corp',
      url: 'https://git.example.com',
      login: 'ann',
      token: 't',
      sshHost: 'ssh.git.example.com',
      isDefault: true,
      source: 'tea'
    }
  ])
  assert.equal(matched?.name, 'corp')
})
