// package_card/pass_scan/passCode.js —— 识卡结果 JSON 文件（三端互通的「扫描结果」数据格式）
//
// 用途：一端识别/确认后，把结果保存成 .json 文件，在另一端（微信、Windows、安卓）导入后
// 写入展柜，并通过账号系统上传云端保存。微信端按约定只支持导入、不提供导出（页面层用
// 条件编译控制）。
//
// 文件格式（UTF-8 JSON，缩进 2 格，方便直接打开看）：
//   {
//     "format": "akpass-result",
//     "v": 1,
//     "at": 1790000000000,
//     "items": [
//       { "en": "Specter", "cn": "幽灵鲨", "boxId": "12.0", "elite": 1 }
//     ]
//   }
// 字段说明：
//   - en / cn 至少带一个；cn 缺失时导入端用内置干员表按英文名换回中文名。
//   - 盒号必须带上：同名干员可能在常规盒与联动盒里都出现（如幽灵鲨 12.0 / 嘉年华2022）。
//   - elite：1 = 精一（纯色），2 = 精二（彩窗）。
//
// 只放纯函数，不依赖 uni / DOM，方便 node 单测。

export const RESULT_FORMAT = "akpass-result";
const MAX_TEXT = 2000000;

/**
 * 生成一份识卡结果 JSON 文本（导出用）。
 * @param {{en:string, cn?:string, boxId:string, elite:1|2}[]} items
 * @param {number} [ts]
 * @returns {string} 空结果时返回 ''
 */
export function buildResultJson(items, ts) {
	const rows = [];
	const seen = {};
	const list = items || [];
	for (let i = 0; i < list.length; i++) {
		const it = list[i] || {};
		const en = String(it.en || "").trim();
		const cn = String(it.cn || "").trim();
		const boxId = String(it.boxId || "").trim();
		if ((!en && !cn) || !boxId) continue;
		const elite = Number(it.elite) === 2 ? 2 : 1;
		const k = (en || cn).toUpperCase() + "|" + boxId + "|" + elite;
		if (seen[k]) continue;
		seen[k] = 1;
		const row = { en, cn, boxId, elite };
		if (!row.cn) delete row.cn;
		rows.push(row);
	}
	if (!rows.length) return "";
	return JSON.stringify({ format: RESULT_FORMAT, v: 1, at: Math.round(ts || Date.now()), items: rows }, null, 2);
}

/**
 * 解析一份识卡结果 JSON 文本（导入用）。
 * 兼容：标准格式；只有 {items:[...]} / 顶层数组；
 * item 里的盒子字段也认 box / box_id，精二字段也认 elite2；item 可以是 [en, boxId, elite] 三元组。
 * @param {string} text
 * @param {{enToCn?:Object<string,string>}} [opts]
 * @returns {{ok:boolean, items:{en:string,cn:string,boxId:string,elite:1|2}[], ts:number, error?:string}}
 */
export function parseResultFile(text, opts) {
	const s = String(text == null ? "" : text);
	if (!s.trim()) return { ok: false, items: [], ts: 0, error: "文件内容为空" };
	if (s.length > MAX_TEXT) return { ok: false, items: [], ts: 0, error: "文件太大，不像是识卡结果文件" };
	let doc = null;
	try {
		doc = JSON.parse(s);
	} catch (e) {
		return { ok: false, items: [], ts: 0, error: "不是有效的 JSON 文件" };
	}
	if (Array.isArray(doc)) doc = { items: doc };
	if (!doc || typeof doc !== "object") return { ok: false, items: [], ts: 0, error: "不是有效的识卡结果文件" };
	if (doc.format && doc.format !== RESULT_FORMAT) return { ok: false, items: [], ts: 0, error: "不是识卡结果文件（format 不匹配）" };
	const rows = Array.isArray(doc.items) ? doc.items : null;
	if (!rows) return { ok: false, items: [], ts: 0, error: "文件里没有 items 列表" };

	const enToCn = (opts && opts.enToCn) || {};
	const items = [];
	const seen = {};
	let ts = Number(doc.at) || 0;
	for (let i = 0; i < rows.length; i++) {
		const raw = rows[i];
		let en = "";
		let cn = "";
		let boxId = "";
		let elite = 1;
		if (Array.isArray(raw)) {
			en = raw[0];
			boxId = raw[1];
			elite = raw[2];
		} else if (raw && typeof raw === "object") {
			en = raw.en || raw.nameEn || raw.enName || "";
			cn = raw.cn || raw.name || raw.nameCn || "";
			boxId = raw.boxId || raw.box_id || raw.box || "";
			elite = raw.elite != null ? raw.elite : raw.eliteLevel;
		} else {
			continue;
		}
		en = String(en || "").trim();
		cn = String(cn || "").trim();
		boxId = String(boxId || "").trim();
		if (!en && !cn) continue;
		if (!boxId) continue;
		const lv = Number(elite) === 2 ? 2 : 1;
		const k = (en || cn).toUpperCase() + "|" + boxId + "|" + lv;
		if (seen[k]) continue;
		seen[k] = 1;
		if (!cn && en) cn = enToCn[en.toUpperCase()] || "";
		items.push({ en: en || cn, cn, boxId, elite: lv });
	}
	if (!items.length) return { ok: false, items: [], ts, error: "文件里没有可用的记录（需要每条都带干员名和盒号）" };
	if (!ts) ts = Date.now();
	return { ok: true, items, ts };
}

/**
 * 把一批记录写进 ownedCharacters 结构的副本（不修改传入对象）。
 * @param {Object} owned
 * @param {{cn:string,en:string,boxId:string,elite:1|2}[]} items
 * @returns {{owned:Object, added:Array, already:Array, failed:Array}}
 */
export function lightItems(owned, items) {
	const base = owned && typeof owned === "object" && !Array.isArray(owned) ? owned : {};
	const next = { ...base };
	const added = [];
	const already = [];
	const failed = [];
	const list = items || [];
	for (let i = 0; i < list.length; i++) {
		const it = list[i] || {};
		const cn = String(it.cn || "").trim();
		const boxId = String(it.boxId || "").trim();
		const level = it.elite === 2 ? "elite2" : "elite1";
		if (!cn || !boxId) {
			failed.push(it);
			continue;
		}
		const prev = next[cn] && typeof next[cn] === "object" ? next[cn] : {};
		const boxPrev = prev[boxId] && typeof prev[boxId] === "object" ? prev[boxId] : {};
		const lvPrev = boxPrev[level] && typeof boxPrev[level] === "object" ? boxPrev[level] : {};
		if (lvPrev.owned) {
			already.push({ ...it, cn });
			continue;
		}
		const count = typeof lvPrev.count === "number" && lvPrev.count > 0 ? lvPrev.count : 1;
		const nextBox = {
			elite1: { owned: false, count: 0, paired: false },
			elite2: { owned: false, count: 0, paired: false },
			pair: { owned: false, count: 0 },
			...boxPrev,
			[level]: { owned: true, count, paired: !!lvPrev.paired },
			lastUpdated: Date.now()
		};
		next[cn] = { ...prev, [boxId]: nextBox };
		added.push({ ...it, cn });
	}
	return { owned: next, added, already, failed };
}

export default { RESULT_FORMAT, buildResultJson, parseResultFile, lightItems };
