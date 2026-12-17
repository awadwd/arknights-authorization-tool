/**
 * 本地化 i18n（替代 @dcloudio/uni-i18n，避免小程序端多一个外部依赖）
 * 保留与官方一致的调用方式：const { t } = initVueI18n(); t('uni-calender.ok')
 */
const zhHans = {
	'uni-calender.ok': '确定',
	'uni-calender.cancel': '取消',
	'uni-calender.today': '今日',
	'uni-calender.SUN': '日',
	'uni-calender.MON': '一',
	'uni-calender.TUE': '二',
	'uni-calender.WED': '三',
	'uni-calender.THU': '四',
	'uni-calender.FRI': '五',
	'uni-calender.SAT': '六'
}

export function initVueI18n(messages) {
	const dict = (messages && messages['zh-Hans']) || zhHans
	const t = (key) => {
		if (key === undefined || key === null) return ''
		if (dict[key] !== undefined) return dict[key]
		// 兼容嵌套写法 a.b.c
		let cur = dict
		const parts = String(key).split('.')
		for (let i = 0; i < parts.length; i++) {
			if (cur === undefined || cur === null) return ''
			cur = cur[parts[i]]
		}
		return typeof cur === 'string' ? cur : ''
	}
	return { t }
}

export default { initVueI18n }
