const assert = require('node:assert/strict')
const { mkdtemp, readFile, rm, writeFile } = require('node:fs/promises')
const { tmpdir } = require('node:os')
const path = require('node:path')
const test = require('node:test')
const {
  buildMatchesHead,
  clearStaleTaskBoardLock,
  ensureRepositoryReady,
  processCanOwnTaskBoardLock,
} = require('./update-bootstrap')
const { mainWindowChrome } = require('./window-chrome')
const { createWindowDragController } = require('./window-drag')

test('keeps the Windows main window frameless and movable', () => {
  assert.deepEqual(mainWindowChrome('win32'), { frame: false, movable: true })
  assert.deepEqual(mainWindowChrome('darwin'), { titleBarStyle: 'hidden' })
  assert.deepEqual(mainWindowChrome('linux'), {
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#ffffff', symbolColor: '#0f1115' },
  })
})

test('moves only the window that owns the active pointer gesture', () => {
  const positions = []
  const win = {
    isDestroyed: () => false,
    isMaximized: () => false,
    getPosition: () => [100, 200],
    setPosition: (x, y) => positions.push([x, y]),
  }
  const other = { ...win }
  const drag = createWindowDragController()

  assert.equal(drag.start(win, { x: 140, y: 225 }), true)
  assert.equal(drag.move(other, { x: 300, y: 400 }), false)
  assert.equal(drag.move(win, { x: 300.4, y: 400.6 }), true)
  assert.deepEqual(positions, [[260, 376]])
  assert.equal(drag.end(win), true)
  assert.equal(drag.move(win, { x: 500, y: 500 }), false)
})

test('rejects invalid window-drag coordinates', () => {
  const win = {
    isDestroyed: () => false,
    isMaximized: () => false,
    getPosition: () => [0, 0],
    setPosition: () => assert.fail('invalid coordinates must not move the window'),
  }
  const drag = createWindowDragController()
  assert.equal(drag.start(win, { x: Number.NaN, y: 0 }), false)
  assert.equal(drag.start(win, { x: 0, y: 0 }), true)
  assert.equal(drag.move(win, { x: Number.POSITIVE_INFINITY, y: 0 }), false)
})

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

test('removes a task-board lock only after confirming its owner is absent', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'dsh-desktop-lock-'))
  const lockPath = path.join(directory, 'ledger-v2.lock')
  try {
    await writeFile(lockPath, JSON.stringify({ pid: 22444, token: 'stale' }))
    assert.deepEqual(await clearStaleTaskBoardLock({ lockPath, canOwn: () => false }), {
      removed: true,
      pid: 22444,
    })
    await assert.rejects(readFile(lockPath), error => error?.code === 'ENOENT')

    await writeFile(lockPath, JSON.stringify({ pid: process.pid, token: 'live' }))
    assert.deepEqual(await clearStaleTaskBoardLock({ lockPath, canOwn: () => true }), { removed: false })
    assert.match(await readFile(lockPath, 'utf8'), /"live"/u)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('preserves a stale task-board lock replaced during inspection', async () => {
  const values = [
    JSON.stringify({ pid: 22444, token: 'inspected' }),
    JSON.stringify({ pid: 22555, token: 'replacement' }),
  ]
  let removed = false

  assert.deepEqual(await clearStaleTaskBoardLock({
    lockPath: 'ledger-v2.lock',
    read: async () => values.shift(),
    remove: async () => { removed = true },
    canOwn: () => false,
  }), { removed: false })
  assert.equal(removed, false)
})

test('distinguishes a Windows PID reused by a non-Node application', async () => {
  assert.equal(await processCanOwnTaskBoardLock(process.pid, {
    platform: 'win32',
    run: async () => ({ stdout: '"UGREEN NAS.exe","22444"\r\n' }),
  }), false)
  assert.equal(await processCanOwnTaskBoardLock(process.pid, {
    platform: 'win32',
    run: async () => ({ stdout: '"node.exe","22444"\r\n' }),
  }), true)
})
