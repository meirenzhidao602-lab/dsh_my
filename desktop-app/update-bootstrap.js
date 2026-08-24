/** Repository preparation used by the desktop process before it starts DSH. */

const { execFile, spawn } = require('child_process')
const { readFile, unlink } = require('fs/promises')
const path = require('path')
const { promisify } = require('util')

const execFileAsync = promisify(execFile)
const BUILD_RECORD = path.join('.dsh-build', 'client-build-environment.json')

/** Return the repository commit that the current checkout names. */
async function readHeadCommit(repository) {
  const { stdout } = await execFileAsync('git', ['rev-parse', 'HEAD'], {
    cwd: repository,
    windowsHide: true,
  })
  return stdout.trim()
}

/** Return the commit recorded by the most recent complete client build. */
async function readBuildCommit(repository) {
  try {
    const contents = await readFile(path.join(repository, BUILD_RECORD), 'utf8')
    const record = JSON.parse(contents)
    const commit = record?.environment?.DSH_CLIENT_COMMIT_HASH
    return typeof commit === 'string' && commit.length > 0 ? commit : undefined
  } catch (error) {
    if (error?.code === 'ENOENT' || error instanceof SyntaxError) return undefined
    throw error
  }
}

/** Run one repository preparation command and reject on every non-zero exit. */
function runCommand(command, args, repository, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: repository,
      env,
      windowsHide: true,
      stdio: 'ignore',
    })
    child.once('error', reject)
    child.once('exit', (code, signal) => {
      if (code === 0) resolve()
      else reject(new Error(`${command} ${args.join(' ')} exited with ${code ?? signal ?? 'unknown status'}`))
    })
  })
}

/** Determine whether one abbreviated build commit identifies the checkout. */
function buildMatchesHead(buildCommit, headCommit) {
  return buildCommit !== undefined && headCommit.startsWith(buildCommit)
}

/**
 * Return false only when the operating system confirms that a PID is absent.
 * @param {number} pid - process identifier recorded by the task-board lock.
 * @returns {boolean} whether the PID may still identify a live process.
 */
function processIsAlive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error?.code !== 'ESRCH'
  }
}

/**
 * Return whether a live PID can still identify the Node.js task-board owner.
 * Windows image-name lookup distinguishes PID reuse by unrelated applications;
 * lookup failures remain conservative and preserve the lock.
 * @param {number} pid - process identifier recorded by the task-board lock.
 * @param {object} options - injectable platform and command runner.
 * @returns {Promise<boolean>} whether the recorded process can own the lock.
 */
async function processCanOwnTaskBoardLock(pid, {
  platform = process.platform,
  run = execFileAsync,
} = {}) {
  if (!processIsAlive(pid)) return false
  if (platform !== 'win32') return true
  try {
    const { stdout } = await run('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], {
      windowsHide: true,
    })
    const imageName = /^"([^"]+)"/u.exec(stdout.trim())?.[1]
    return imageName?.toLowerCase() === 'node.exe'
  } catch {
    return true
  }
}

/**
 * Remove one task-board lock only when its recorded owner PID is absent and
 * the file has not changed since inspection.
 * @param {object} options - lock path and injectable filesystem/process operations.
 * @returns {Promise<{ removed: boolean, pid?: number }>} cleanup result.
 */
async function clearStaleTaskBoardLock({
  lockPath,
  read = readFile,
  remove = unlink,
  canOwn = processCanOwnTaskBoardLock,
}) {
  let inspected
  try {
    inspected = await read(lockPath, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') return { removed: false }
    throw error
  }
  let record
  try {
    record = JSON.parse(inspected)
  } catch {
    return { removed: false }
  }
  const pid = record?.pid
  if (!Number.isSafeInteger(pid) || pid <= 0 || await canOwn(pid)) return { removed: false }

  let current
  try {
    current = await read(lockPath, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') return { removed: false }
    throw error
  }
  if (current !== inspected) return { removed: false }
  try {
    await remove(lockPath)
  } catch (error) {
    if (error?.code === 'ENOENT') return { removed: false }
    throw error
  }
  return { removed: true, pid }
}

/**
 * Install the locked dependency graph and rebuild after an update changed HEAD.
 * @param {object} options - preparation dependencies and repository settings.
 * @returns {Promise<{ rebuilt: boolean, headCommit: string }>} preparation result.
 */
async function ensureRepositoryReady({
  repository,
  env = process.env,
  readHead = readHeadCommit,
  readBuild = readBuildCommit,
  run = runCommand,
  pnpm = process.env.DSH_PNPM_BIN || (process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm'),
}) {
  const headCommit = await readHead(repository)
  if (buildMatchesHead(await readBuild(repository), headCommit)) {
    return { rebuilt: false, headCommit }
  }

  await run(pnpm, ['install', '--frozen-lockfile'], repository, env)
  await run(pnpm, ['run', 'build'], repository, env)
  if (!buildMatchesHead(await readBuild(repository), headCommit)) {
    throw new Error('The build completed without recording the checked-out commit.')
  }
  return { rebuilt: true, headCommit }
}

module.exports = {
  buildMatchesHead,
  clearStaleTaskBoardLock,
  ensureRepositoryReady,
  processCanOwnTaskBoardLock,
  processIsAlive,
  readBuildCommit,
  readHeadCommit,
  runCommand,
}
