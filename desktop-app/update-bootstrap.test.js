const assert = require('node:assert/strict')
const test = require('node:test')
const { buildMatchesHead, ensureRepositoryReady } = require('./update-bootstrap')

test('accepts the abbreviated commit emitted by the build record', () => {
  assert.equal(buildMatchesHead('1234567', '1234567890abcdef'), true)
  assert.equal(buildMatchesHead('7654321', '1234567890abcdef'), false)
})

test('does not run package commands when the checkout is already built', async () => {
  const calls = []
  const result = await ensureRepositoryReady({
    repository: 'repository',
    readHead: async () => '1234567890abcdef',
    readBuild: async () => '1234567',
    run: async (...args) => calls.push(args),
  })

  assert.deepEqual(result, { rebuilt: false, headCommit: '1234567890abcdef' })
  assert.deepEqual(calls, [])
})

test('installs and builds a changed checkout before accepting it', async () => {
  const calls = []
  let buildCommit = '1111111'
  const result = await ensureRepositoryReady({
    repository: 'repository',
    env: { TEST: '1' },
    pnpm: 'pnpm-test',
    readHead: async () => '2222222222222222',
    readBuild: async () => buildCommit,
    run: async (command, args, repository, env) => {
      calls.push({ command, args, repository, env })
      if (args[0] === 'run') buildCommit = '2222222'
    },
  })

  assert.equal(result.rebuilt, true)
  assert.deepEqual(calls.map(call => [call.command, ...call.args]), [
    ['pnpm-test', 'install', '--frozen-lockfile'],
    ['pnpm-test', 'run', 'build'],
  ])
})

test('refuses to start from an unrecorded build', async () => {
  await assert.rejects(ensureRepositoryReady({
    repository: 'repository',
    readHead: async () => '2222222222222222',
    readBuild: async () => undefined,
    run: async () => {},
  }), /without recording/u)
})
