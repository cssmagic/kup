import fs from 'fs/promises'
import os from 'os'
import path from 'path'

import { afterEach, describe, expect, it, vi } from 'vitest'
import inquirer from 'inquirer'

import { KupError } from '../../lib/error.js'
import { main } from '../../lib/main.js'
import * as syncModule from '../../lib/sync.js'

const tempDirs = []
const originalCwd = process.cwd()

afterEach(async () => {
	vi.restoreAllMocks()
	delete process.env.GITHUB_TOKEN
	process.chdir(originalCwd)
	await Promise.all(tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })))
})

describe('main()', () => {
	it('publishes and updates files in order using each file’s metadata', async () => {
		const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kup-main-test-'))
		tempDirs.push(dir)
		const first = path.join(dir, 'new.md')
		const second = path.join(dir, 'existing.md')
		await fs.writeFile(first, '---\nrepo: a/one\n---\n# First\n')
		await fs.writeFile(second, '---\nrepo: b/two\nid: 42\n---\n# Second\n')
		process.env.GITHUB_TOKEN = 'ghp_test_token_value_12345'
		const post = vi.spyOn(syncModule, 'postIssue').mockResolvedValue(undefined)
		const update = vi.spyOn(syncModule, 'updateIssue').mockResolvedValue(undefined)

		await main({ _: [first, second], yes: true })

		expect(post).toHaveBeenCalledWith(expect.objectContaining({ title: 'First' }),
			'a/one', expect.objectContaining({ file: first, yes: true }))
		expect(update).toHaveBeenCalledWith(expect.objectContaining({ title: 'Second' }), 'b/two', 42)
		expect(post).toHaveBeenCalledBefore(update)
	})

	it('stops at a failed file without publishing later files', async () => {
		const post = vi.spyOn(syncModule, 'postIssue').mockResolvedValue(undefined)
		await expect(main({ _: ['missing.md', 'README.md'], repo: 'a/one' }))
			.rejects.toThrow('missing.md')
		expect(post).not.toHaveBeenCalled()
	})

	it('throws a KupError when the input file cannot be read', async () => {
		await expect(main({
			_: ['missing.md'],
			repo: '',
			id: 0,
		})).rejects.toMatchObject({
			name: 'KupError',
			outputLines: [
				{ method: 'error', text: '[Kup] [Error] Cannot read file "missing.md"!' },
				expect.objectContaining({ method: 'error' }),
			],
		})
	})

	it('throws a KupError when no repo can be resolved', async () => {
		const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kup-main-test-'))
		tempDirs.push(tempDir)
		const filename = path.join(tempDir, 'note.md')
		await fs.writeFile(filename, '# Title\n\nBody\n', 'utf8')

		await expect(main({
			_: [filename],
			repo: '',
			id: 0,
		})).rejects.toMatchObject({
			name: 'KupError',
			outputLines: [
				{ method: 'error', text: '[Kup] [Error] Cannot get `repo` to sync to!' },
			],
		})
	})

	it('stops early in parse-only mode without reaching token lookup', async () => {
		const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kup-main-test-'))
		tempDirs.push(tempDir)
		const filename = path.join(tempDir, 'note.md')
		await fs.writeFile(filename, '# Title\n\nBody\n', 'utf8')
		const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})

		await expect(main({
			_: [filename],
			repo: '',
			id: 0,
			parseOnly: true,
		})).resolves.toBeUndefined()

		expect(logSpy).toHaveBeenCalledWith('[Kup] [Debug] fileInfo =', {
			meta: {},
			title: 'Title',
			content: 'Body\n',
		})
	})

	it('passes repo source metadata to postIssue() when creating a new issue', async () => {
		const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kup-main-test-'))
		tempDirs.push(tempDir)
		const filename = path.join(tempDir, 'note.md')
		await fs.writeFile(filename, '# Title\n\nBody\n', 'utf8')
		process.env.GITHUB_TOKEN = 'ghp_test_token_value_12345'

		const postSpy = vi.spyOn(syncModule, 'postIssue').mockResolvedValue(undefined)

		await expect(main({
			_: [filename],
			repo: 'cssmagic/kup',
			id: 0,
		})).resolves.toBeUndefined()

		expect(postSpy).toHaveBeenCalledWith(expect.any(Object), 'cssmagic/kup', {
			file: filename,
			repoSource: 'cli',
			hasRepoInMeta: false,
			yes: false,
		})
	})

	it('still prompts for a token in yes mode when GITHUB_TOKEN is missing', async () => {
		const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kup-main-test-'))
		tempDirs.push(tempDir)
		const filename = path.join(tempDir, 'note.md')
		await fs.writeFile(filename, '# Title\n\nBody\n', 'utf8')

		const promptSpy = vi.spyOn(inquirer, 'prompt').mockResolvedValue({
			token: 'ghp_test_token_value_12345',
		})
		const postSpy = vi.spyOn(syncModule, 'postIssue').mockResolvedValue(undefined)

		await expect(main({
			_: [filename],
			repo: 'cssmagic/kup',
			id: 0,
			yes: true,
		})).resolves.toBeUndefined()

		expect(promptSpy).toHaveBeenCalledWith([
			expect.objectContaining({
				name: 'token',
				type: 'input',
			}),
		])
		expect(postSpy).toHaveBeenCalledWith(expect.any(Object), 'cssmagic/kup', expect.objectContaining({
			yes: true,
		}))
	})

	it('prompts before using a repo guessed from package.json#repository', async () => {
		const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kup-main-test-'))
		tempDirs.push(tempDir)
		const filename = path.join(tempDir, 'note.md')
		await fs.writeFile(filename, '# Title\n\nBody\n', 'utf8')
		await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({
			repository: {
				type: 'git',
				url: 'git+https://github.com/cssmagic/kup.git',
			},
		}, null, '\t'), 'utf8')
		process.env.GITHUB_TOKEN = 'ghp_test_token_value_12345'

		vi.spyOn(inquirer, 'prompt').mockResolvedValue({ useGuessedRepo: true })
		const postSpy = vi.spyOn(syncModule, 'postIssue').mockResolvedValue(undefined)

		await expect(main({
			_: [filename],
			repo: '',
			id: 0,
		})).resolves.toBeUndefined()

		expect(postSpy).toHaveBeenCalledWith(expect.any(Object), 'cssmagic/kup', {
			file: filename,
			repoSource: 'package.repository',
			hasRepoInMeta: false,
			yes: false,
		})
	})

	it('uses a guessed repo without prompting in yes mode', async () => {
		const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kup-main-test-'))
		tempDirs.push(tempDir)
		const filename = path.join(tempDir, 'note.md')
		await fs.writeFile(filename, '# Title\n\nBody\n', 'utf8')
		await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({
			repository: 'github:cssmagic/kup',
		}, null, '\t'), 'utf8')
		process.env.GITHUB_TOKEN = 'ghp_test_token_value_12345'

		const promptSpy = vi.spyOn(inquirer, 'prompt')
		const postSpy = vi.spyOn(syncModule, 'postIssue').mockResolvedValue(undefined)

		await expect(main({
			_: [filename],
			repo: '',
			id: 0,
			yes: true,
		})).resolves.toBeUndefined()

		expect(promptSpy).not.toHaveBeenCalled()
		expect(postSpy).toHaveBeenCalledWith(expect.any(Object), 'cssmagic/kup', {
			file: filename,
			repoSource: 'package.repository',
			hasRepoInMeta: false,
			yes: true,
		})
	})

	it('continues to fail when the user rejects a guessed repo', async () => {
		const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kup-main-test-'))
		tempDirs.push(tempDir)
		const filename = path.join(tempDir, 'note.md')
		await fs.writeFile(filename, '# Title\n\nBody\n', 'utf8')
		await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({
			repository: 'github:cssmagic/kup',
		}, null, '\t'), 'utf8')

		vi.spyOn(inquirer, 'prompt').mockResolvedValue({ useGuessedRepo: false })

		await expect(main({
			_: [filename],
			repo: '',
			id: 0,
		})).rejects.toMatchObject({
			name: 'KupError',
			outputLines: [
				{ method: 'error', text: '[Kup] [Error] Cannot get `repo` to sync to!' },
			],
		})
	})

	it('prompts before using a repo guessed from .git/config remote origin', async () => {
		const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kup-main-test-'))
		tempDirs.push(tempDir)
		await fs.mkdir(path.join(tempDir, '.git'), { recursive: true })
		const filename = path.join(tempDir, 'note.md')
		await fs.writeFile(filename, '# Title\n\nBody\n', 'utf8')
		await fs.writeFile(path.join(tempDir, '.git', 'config'), [
			'[remote "origin"]',
			'\turl = git@github.com:cssmagic/kup.git',
		].join('\n'), 'utf8')
		process.env.GITHUB_TOKEN = 'ghp_test_token_value_12345'

		const promptSpy = vi.spyOn(inquirer, 'prompt').mockResolvedValue({ useGuessedRepo: true })
		const postSpy = vi.spyOn(syncModule, 'postIssue').mockResolvedValue(undefined)

		await expect(main({
			_: [filename],
			repo: '',
			id: 0,
		})).resolves.toBeUndefined()

		expect(promptSpy).toHaveBeenCalledWith([
			expect.objectContaining({
				message: 'Kup guessed the GitHub repo "cssmagic/kup" from .git/config remote "origin", use it?',
			}),
		])
		expect(postSpy).toHaveBeenCalledWith(expect.any(Object), 'cssmagic/kup', {
			file: filename,
			repoSource: 'git.origin',
			hasRepoInMeta: false,
			yes: false,
		})
	})

	it('dumps an issue to the default local path when no file is specified', async () => {
		const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kup-main-test-'))
		tempDirs.push(tempDir)
		process.chdir(tempDir)
		process.env.GITHUB_TOKEN = 'ghp_test_token_value_12345'

		const dumpSpy = vi.spyOn(syncModule, 'dumpIssue').mockResolvedValue(undefined)

		await expect(main({
			_: [],
			dump: true,
			repo: 'cssmagic/kup',
			id: 24,
			yes: true,
		})).resolves.toBeUndefined()

		expect(dumpSpy).toHaveBeenCalledWith('cssmagic/kup', 24, expect.objectContaining({
			repoSource: 'cli',
			yes: true,
		}))
		expect(path.basename(dumpSpy.mock.calls[0][2].file)).toBe('24.md')
	})

	it('does not read the dump target file when repo and id are both provided', async () => {
		const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kup-main-test-'))
		tempDirs.push(tempDir)
		const filename = path.join(tempDir, 'output.md')
		process.env.GITHUB_TOKEN = 'ghp_test_token_value_12345'

		const dumpSpy = vi.spyOn(syncModule, 'dumpIssue').mockResolvedValue(undefined)

		await expect(main({
			_: [filename],
			dump: true,
			repo: 'cssmagic/kup',
			id: 24,
		})).resolves.toBeUndefined()

		expect(dumpSpy).toHaveBeenCalledWith('cssmagic/kup', 24, {
			file: filename,
			repoSource: 'cli',
			yes: false,
		})
	})

	it('reads the dump target file metadata when id needs to be resolved from it', async () => {
		const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kup-main-test-'))
		tempDirs.push(tempDir)
		const filename = path.join(tempDir, 'output.md')
		await fs.writeFile(filename, '---\nid: 24\n---\n', 'utf8')
		process.env.GITHUB_TOKEN = 'ghp_test_token_value_12345'

		const dumpSpy = vi.spyOn(syncModule, 'dumpIssue').mockResolvedValue(undefined)

		await expect(main({
			_: [filename],
			dump: true,
			repo: 'cssmagic/kup',
			id: 0,
		})).resolves.toBeUndefined()

		expect(dumpSpy).toHaveBeenCalledWith('cssmagic/kup', 24, {
			file: filename,
			repoSource: 'cli',
			yes: false,
		})
	})

	it('throws a KupError when dump mode cannot resolve the issue id', async () => {
		const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kup-main-test-'))
		tempDirs.push(tempDir)
		const filename = path.join(tempDir, 'note.md')
		await fs.writeFile(filename, '---\nrepo: cssmagic/kup\n---\n\nBody\n', 'utf8')
		process.env.GITHUB_TOKEN = 'ghp_test_token_value_12345'

		await expect(main({
			_: [filename],
			dump: true,
			repo: '',
			id: 0,
		})).rejects.toMatchObject({
			name: 'KupError',
			outputLines: [
				{ method: 'error', text: '[Kup] [Error] Cannot get `id` to dump!' },
			],
		})
	})
})
