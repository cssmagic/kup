import { describe, expect, it } from 'vitest'
import { execaNode } from 'execa'
import fs from 'fs/promises'
import os from 'os'
import path from 'path'

import { cliPath, projectRoot } from '../helpers/paths.js'

describe('CLI', () => {
	it('shows help output', async () => {
		const result = await execaNode(cliPath, ['--help'], {
			cwd: projectRoot,
		})

		expect(result.stdout).toContain('kup <file> [files...] [options]')
		expect(result.stdout).toContain('--repo')
		expect(result.stdout).toContain('--dump')
		expect(result.stdout).toContain('-y, --yes')
		expect(result.stdout).not.toContain('--debug')
	})

	it('parses all input files in order without posting', async () => {
		const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kup-cli-test-'))
		try {
			await fs.writeFile(path.join(dir, 'one.md'), '# First\n')
			await fs.writeFile(path.join(dir, 'two.md'), '# Second\n')
			const result = await execaNode(cliPath, ['one.md', 'two.md', '--parse-only'], { cwd: dir })

			expect(result.stdout).toMatch(/title: 'First'[\s\S]*title: 'Second'/)
			expect(result.stderr).toBe('')
		} finally {
			await fs.rm(dir, { recursive: true, force: true })
		}
	})

	it.each([['--dump'], ['--id', '42']])('rejects %s for multiple files', async (...args) => {
		const result = await execaNode(cliPath, ['a.md', 'b.md', ...args], { reject: false })
		expect(result.exitCode).toBe(1)
		expect(result.stderr).toContain('Cannot use ' + args[0] + ' with multiple files')
	})

	it('supports -y as an alias for --yes', async () => {
		const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kup-cli-test-'))
		const filename = path.join(tempDir, 'note.md')
		await fs.writeFile(filename, '# Title\n\nBody\n', 'utf8')

		const result = await execaNode(cliPath, [filename, '--parse-only', '--debug', '-y'], {
			cwd: projectRoot,
		})

		expect(result.stdout).toContain('yes: true')
		expect(result.stdout).toContain('y: true')
		await fs.rm(tempDir, { recursive: true, force: true })
	})

	it('supports parse-only mode for markdown without front matter', async () => {
		const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kup-cli-test-'))
		const filename = path.join(tempDir, 'note.md')
		await fs.writeFile(filename, '# 一级标题 (no-meta.md)\n\n正文\n', 'utf8')

		const result = await execaNode(cliPath, [filename, '--parse-only'], {
			cwd: projectRoot,
		})

		expect(result.stdout).toContain('[Kup] [Debug] fileInfo =')
		expect(result.stdout).toContain("title: '一级标题 (no-meta.md)'")
		expect(result.stdout).toContain('[Kup] Done!')
		await fs.rm(tempDir, { recursive: true, force: true })
	})

	it('enables internal debug mode with the hidden --debug flag', async () => {
		const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kup-cli-test-'))
		const filename = path.join(tempDir, 'note.md')
		await fs.writeFile(filename, '# Title\n\nBody\n', 'utf8')

		const result = await execaNode(cliPath, [filename, '--parse-only', '--debug'], {
			cwd: projectRoot,
		})

		expect(result.stdout).toContain('[Kup] [Debug] Debug Mode is ON!')
		expect(result.stdout).toContain('debug: true')
		await fs.rm(tempDir, { recursive: true, force: true })
	})

	it('fails validation for an invalid repo argument', async () => {
		const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kup-cli-test-'))
		const filename = path.join(tempDir, 'note.md')
		await fs.writeFile(filename, '# Title\n\nBody\n', 'utf8')

		const result = await execaNode(cliPath, [filename, '--repo', 'invalid'], {
			cwd: projectRoot,
			reject: false,
		})

		expect(result.exitCode).toBe(1)
		expect(result.stderr).toContain('`repo` must match `{owner}/{repo}` pattern!')
		await fs.rm(tempDir, { recursive: true, force: true })
	})

	it('prints handled main errors without a stack trace', async () => {
		const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kup-cli-test-'))
		const filename = path.join(tempDir, 'note.md')
		await fs.writeFile(filename, '# Title\n\nBody\n', 'utf8')

		const result = await execaNode(cliPath, [filename], {
			cwd: projectRoot,
			reject: false,
		})

		expect(result.exitCode).toBe(1)
		expect(result.stderr).toContain('[Kup] [Error] Cannot get `repo` to sync to!')
		expect(result.stderr).not.toContain('KupError:')
		await fs.rm(tempDir, { recursive: true, force: true })
	})

	it('accepts dump mode without a file when --id is provided', async () => {
		const result = await execaNode(cliPath, ['--dump', '--repo', 'cssmagic/kup', '--id', '1', '--help'], {
			cwd: projectRoot,
		})

		expect(result.exitCode).toBe(0)
	})
})
