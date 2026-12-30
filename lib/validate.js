function validate(argv) {
	const {
		dump = false,
		id,
		repo,
		_: files,
	} = argv

	let results = []
	if ('id' in argv) results.push(validateId(id))
	if ('repo' in argv) results.push(validateRepo(repo))
	results.push(validateFiles(files, { required: !dump, dump, hasId: 'id' in argv }))
	if (dump) results.push(validateDumpArgs(argv))
	// 筛选出有错误的结果
	const errorResults = results.filter((result) => result.status === false)

	// 处理校验结果
	errorResults.forEach((result) => {
		console.error('[Kup] [Error] ' + result.errorMsg)
	})

	return errorResults.length < 1
}

function validateId(id) {
	let errorMsg = ''
	if (id <= 0 || !Number.isInteger(id)) {
		errorMsg = '`id` must be a positive integer!'
	}
	return {
		status: !errorMsg,
		errorMsg,
	}
}
function validateRepo(repo) {
	const REPO_PATTERN = /^[\w.-]+\/[\w.-]+$/
	let errorMsg = ''
	if (!repo) {
		errorMsg = '`repo` must be a string!'
	} else if (!REPO_PATTERN.test(repo)) {
		errorMsg = '`repo` must match `{owner}/{repo}` pattern!'
	}
	return {
		status: !errorMsg,
		errorMsg,
	}
}
function validateFiles(files, { required = true, dump = false, hasId = false } = {}) {
	let errorMsg = ''
	if (required && !files.length) {
		errorMsg = 'Must specify a local file!'
	} else if (files.some((item) => !item)) {
		errorMsg = 'File name must not be empty!'
	} else if (files.length > 1 && (dump || hasId)) {
		errorMsg = `Cannot use ${ dump ? '--dump' : '--id' } with multiple files!`
	}
	return {
		status: !errorMsg,
		errorMsg,
	}
}

function validateDumpArgs(argv) {
	const {
		_: files,
	} = argv

	let errorMsg = ''
	if (!files.length && !('id' in argv)) {
		errorMsg = 'Must specify a local file or `--id` in dump mode!'
	}

	return {
		status: !errorMsg,
		errorMsg,
	}
}

export {
	validate,
	validateDumpArgs,
	validateId,
	validateRepo,
	validateFiles,
}
