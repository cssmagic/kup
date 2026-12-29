import YAML from 'yaml'

import { KupError, errorLine } from './error.js'
import { isPlainObject } from './util.js'

// parse markdown file:
// - extract metadata in yaml format
// - extract main title from h1

const SEPARATOR = '---'
const SEPARATOR_END_ALT = '...'
const LF = '\n'

function parse(text) {
	// trim leading LF
	const lines = text.trimStart().split(LF)

	// console.log(_detectMetaSectionLineQty(lines))
	const metaLineQty = _detectMetaSectionLineQty(lines)
	let meta = {}
	if (metaLineQty > 2) {
		meta = _parseMetaSection(lines, metaLineQty)
	}

	// 注意：这个函数会修改原数组
	_stripMetaSection(lines, metaLineQty)

	// 从正文中获取一级标题作为备用 title
	let title = _getTitleFromMainBody(lines[0])
	// 如果采用正文的一级标题作为最终 title，则从正文中去除一级标题，以免复重
	if (!meta.title && title) lines[0] = ''

	// console.log(lines)
	return {
		meta,
		title,
		content: lines.join(LF).trimStart(),
	}
}

function _detectMetaSectionLineQty(lines) {
	const firstLine = lines[0] || ''
	const secondLine = lines[1] || ''
	const hasSeparatorStart = firstLine.trimEnd() === SEPARATOR
	const noEmptyLineAfterSeparatorStart = !!secondLine.trimEnd()
	const hasYamlKey = /^#?\s*[\w\-]+:/.test(secondLine.trim())

	let metaLineQty = 0
	if (hasSeparatorStart && noEmptyLineAfterSeparatorStart && hasYamlKey) {
		// 从第二行 (i = 1) 开始扫描
		for (let i = 1; i < lines.length; i++) {
			let line = lines[i].trimEnd()
			// 遇到结束分隔符，则可以得出行数并退出
			if (line === SEPARATOR || line === SEPARATOR_END_ALT) {
				metaLineQty = i + 1
				break
			}
			// 在遇到结束分隔符之前遇到空行，则视为元数据不存在
			if (!line) break
		}
	}
	return metaLineQty
}

function _parseMetaSection(lines, metaLineQty) {
	// 把分隔符之间的 YAML 代码取出来
	const metaLines = lines.slice(1, metaLineQty - 1)
	// 按 LF 拆行后，CRLF 文档的 YAML 末行会留下一个孤立的 CR
	const yaml = metaLines.join(LF).replace(/\r$/, '')
	let result = {}
	try {
		result = YAML.parse(yaml)
	} catch (e) {
		throw new KupError([
			errorLine('[Kup] [Error] Cannot parse YAML meta section:'),
			errorLine(SEPARATOR),
			errorLine(yaml),
			errorLine(SEPARATOR),
			errorLine(e.message),
		])
	}
	// console.log(result)
	if (!isPlainObject(result)) {
		throw new KupError([
			errorLine('[Kup] [Error] YAML data must be an Object!'),
		])
	}

	// format
	const tags = result.tags
	if (!tags) {
		delete result.tags
	} else if (!Array.isArray(tags)) {
		result.tags = [String(tags)]
	}

	return result
}

// 注意：这个函数会修改原数组
function _stripMetaSection(lines, metaLineQty) {
	lines.splice(0, metaLineQty)

	// trim leading empty lines
	let emptyLineQty = 0
	for (let i = 0; i < lines.length; i++) {
		let line = lines[i].trimEnd()
		if (line) {
			break
		} else {
			emptyLineQty++
		}
	}
	if (emptyLineQty) lines.splice(0, emptyLineQty)
}

function _getTitleFromMainBody(firstLine = '') {
	const re = /^#([^#].*)/
	const result = re.exec(firstLine.trim())
	const title = result ? result[1].trim() : ''
	return title
}

export {
	parse,
}
