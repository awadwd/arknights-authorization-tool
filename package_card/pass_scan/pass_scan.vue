<template>
	<view class="ps-page">
		<!-- 说明 -->
		<view class="ps-head">
			<text class="ps-title">识卡点亮</text>
			<text class="ps-sub">选一张通行证正面照片（支持合照里多张卡分别框选），本地识别英文名与精一/精二，不上传图片；识别完先由你确认再点亮。</text>
		</view>

		<!-- ① 选图 -->
		<view v-if="step === 'pick'" class="ps-pick">
			<view class="ps-pick-btn" @click="choosePhoto">
				<image class="ps-pick-icon" src="/static/pass_scan/ic_album.png" mode="aspectFit" />
				<text class="ps-pick-text">从相册选择 / 拍照</text>
			</view>
			<view class="ps-import-entry" @click="openImport">
				<image class="ps-import-icon" src="/static/pass_scan/ic_import.png" mode="aspectFit" />
				<text class="ps-import-text">导入 JSON 结果文件</text>
			</view>
			<text class="ps-tip">· 单张近拍，或一张合照里有多张卡（支持多框 / 网格切分一次识别多张）</text>
			<text class="ps-tip">· 英文名字高 ≥ 40 像素最稳；合照里的小字只给候选，需人工核对</text>
			<text class="ps-tip">· 尽量避开强反光 / 大角度倾斜</text>

			<view class="ps-notice">
				<text class="ps-notice-title">使用须知</text>
				<text class="ps-notice-item">1. 本功能是<text class="ps-em">单机 OCR 图像识别</text>，<text class="ps-em">未接入任何大模型</text>，识别精度有限，结果仅供参考；识别结束后请核对，有误请在结果页手动修正。</text>
				<text class="ps-notice-item">2. 图片<text class="ps-em">不会上传到服务器</text>，全部在本机处理；但仍请勿使用含身份证、人脸、住址、手机号等隐私信息的照片。</text>
				<text class="ps-notice-item">3. 识别只是辅助记录，不构成对通行证真伪、品相或官方信息的鉴定；是否点亮以你核对后的结果为准。</text>
				<text class="ps-notice-item">4. 本功能需要相册/相机权限；拒绝授权或不方便拍照时，可在展柜里手动点亮，或导入其他端导出的 JSON 结果文件。</text>
				<text class="ps-notice-item">5. 导入的 JSON 文件只在本机解析；点亮后的展柜数据会尝试同步到你登录的账号云端，请只导入你自己信任的文件。</text>
			</view>
		</view>

		<!-- ①b 导入 JSON 结果文件 -->
		<view v-else-if="step === 'import'" class="ps-import">
			<text class="ps-tip">选择其他端（Windows / 安卓）导出的识卡结果 JSON 文件（*.json）。</text>
			<text class="ps-tip">文件只在本机解析；导入点亮后会同步到你登录的账号云端保存。</text>
			<view class="ps-file-pick" @click="pickImportFile">
				<image class="ps-import-icon" src="/static/pass_scan/ic_import.png" mode="aspectFit" />
				<text class="ps-file-name">{{ importFileName || '选择 JSON 文件' }}</text>
			</view>
			<text v-if="importError" class="ps-warn">{{ importError }}</text>
			<view v-if="importItems.length" class="ps-card ps-import-card">
				<text class="ps-sec">解析到 {{ importItems.length }} 条（点一下可取消勾选）</text>
				<view
					v-for="(it, ii) in importItems"
					:key="ii"
					class="ps-cand"
					:class="{ active: !it._skip }"
					@click="toggleImportItem(ii)"
				>
					<view class="ps-cand-main">
						<text class="ps-cand-cn">{{ it.cn || it.en }}</text>
						<text class="ps-cand-en">{{ it.en || it.cn }} · 盒号 {{ it.boxId }}</text>
					</view>
					<text class="ps-cand-score">{{ it.elite === 2 ? '精二' : '精一' }}</text>
					<ak-icon v-if="!it._skip" class="ps-cand-check" name="check-circle-success" size="30" />
				</view>
				<text v-if="importMissing" class="ps-warn">{{ importMissing }} 条因英文名不在内置名单里无法写入，已自动取消。</text>
				<view class="ps-row">
					<button class="ps-btn" @click="backToPick">返回</button>
					<button class="ps-btn primary" :disabled="!importPickCount || busy" @click="applyImport">导入并点亮（{{ importPickCount }}）</button>
				</view>
			</view>
			<view v-else class="ps-row">
				<button class="ps-btn" @click="backToPick">返回</button>
				<button class="ps-btn primary" @click="pickImportFile">选择 JSON 文件</button>
			</view>
		</view>

		<!-- ② 裁剪选卡：单卡 / 自由多框 / 多卡网格切分 -->
		<view v-else-if="step === 'crop'" class="ps-crop-wrap">
			<view class="ps-mode-bar">
				<view class="ps-mode-item" :class="{ active: !gridMode }" @click="setGridMode(false)">自由框选</view>
				<view class="ps-mode-item" :class="{ active: gridMode }" @click="setGridMode(true)">多卡网格切分</view>
			</view>
			<view class="ps-auto-bar">
				<view class="ps-auto-btn" :class="{ disabled: autoBusy || busy }" @click="autoLocate">{{ autoBusy ? '正在找卡牌…' : '自动框出卡牌' }}</view>
				<text class="ps-auto-hint">{{ autoHint || '用卡面左侧竖排 RHODES ISLAND 大字自动找卡并计数' }}</text>
			</view>
			<view v-if="gridMode" class="ps-grid-bar">
				<view class="ps-step">
					<text class="ps-step-label">行</text>
					<view class="ps-step-btn" @click="bumpGrid('rows', -1)">−</view>
					<text class="ps-step-val">{{ gridRows }}</text>
					<view class="ps-step-btn" @click="bumpGrid('rows', 1)">＋</view>
				</view>
				<view class="ps-step">
					<text class="ps-step-label">列</text>
					<view class="ps-step-btn" @click="bumpGrid('cols', -1)">−</view>
					<text class="ps-step-val">{{ gridCols }}</text>
					<view class="ps-step-btn" @click="bumpGrid('cols', 1)">＋</view>
				</view>
				<view class="ps-mini-btn primary" @click="splitGrid">切成 {{ gridRows * gridCols }} 个框</view>
			</view>
			<view
				class="ps-crop-stage"
				:style="{ width: dispW + 'px', height: dispH + 'px' }"
				@touchstart.stop="onTouchStart"
				@touchmove.stop.prevent="onTouchMove"
				@touchend.stop="onTouchEnd"
				@touchcancel.stop="onTouchEnd"
			>
				<image class="ps-crop-img" :src="imgPath" :style="{ width: dispW + 'px', height: dispH + 'px' }" mode="scaleToFill" />
				<view
					v-for="(b, bi) in boxes"
					:key="b.id"
					class="ps-rect"
					:class="{ active: b.id === activeId }"
					:style="boxStyle(b)"
				>
					<text class="ps-rect-tag">{{ gridMode ? '区域' : (bi + 1) }}</text>
					<view v-if="!gridMode && boxes.length > 1" class="ps-rect-del" @click.stop="removeBox(b.id)"><ak-icon name="close" size="20" tone="white" /></view>
					<view v-if="b.id === activeId" class="ps-handle h-tl"></view>
					<view v-if="b.id === activeId" class="ps-handle h-tr"></view>
					<view v-if="b.id === activeId" class="ps-handle h-bl"></view>
					<view v-if="b.id === activeId" class="ps-handle h-br"></view>
				</view>
			</view>
			<text v-if="gridMode" class="ps-crop-tip">拖动 / 缩放框住整片卡片区域，选好行数列数后点「切成 N 个框」，再自由微调每个框</text>
			<text v-else class="ps-crop-tip">点框选中；拖框内移动、拖四角缩放；每张卡一个框（可加框 / 删框）</text>
			<view class="ps-tools" v-if="!gridMode">
				<view class="ps-tool" @click="addBox">＋ 加框</view>
				<view class="ps-tool" :class="{ disabled: boxes.length <= 1 }" @click="removeActiveBox">删当前框</view>
				<text class="ps-tool-count">共 {{ boxes.length }} 个框</text>
			</view>
			<view class="ps-row">
				<button class="ps-btn" @click="choosePhoto">重选</button>
				<button class="ps-btn primary" :disabled="busy || !boxes.length" @click="runRecognize">{{ busy ? '识别中…' : (boxes.length > 1 ? ('识别 ' + boxes.length + ' 张') : '识别这张卡') }}</button>
			</view>
		</view>

		<!-- ③ 结果确认（多张可勾选） -->
		<view v-else class="ps-result">
			<scroll-view class="ps-scroll" scroll-y>
				<view class="ps-result-head">
					<text class="ps-sec ps-sec-inline">识别到 {{ items.length }} 张卡（勾选要写入展柜的）</text>
					<text class="ps-link" @click="toggleAll">{{ allChecked ? '全不选' : '全选' }}</text>
				</view>
				<view v-if="uncheckedCount" class="ps-weak-tip"><ak-icon name="warning-on" size="24" /><text>有 {{ uncheckedCount }} 张没有默认勾选：合照里的小字容易认错，请展开核对（或手动修正）后再点勾选</text></view>

				<view v-for="(it, ii) in items" :key="it.key" class="ps-item" :class="{ checked: it.checked, open: expandedId === it.key }">
					<view class="ps-item-head" @click="toggleExpand(it)">
						<view class="ps-check" :class="{ on: it.checked }" @click.stop="toggleChecked(it)"><ak-icon v-if="it.checked" name="check" size="24" tone="white" /></view>
						<view class="ps-item-main">
							<text class="ps-item-title">卡{{ ii + 1 }} · {{ it.char ? it.char.cn : '未识别' }}</text>
							<text class="ps-item-sub" v-if="it.char">{{ it.char.en || '' }} · {{ it.elite === 2 ? '精二' : '精一' }} · {{ it.boxId ? ('盒号 ' + it.boxId) : '未选盒号' }}</text>
							<text class="ps-item-sub warn" v-else>没把握认准名字：展开点候选，或点「修改」手动输入</text>
						</view>
						<text class="ps-item-tag" :class="{ good: it.manual || it.confident, weak: !it.manual && !it.confident }">{{ it.manual ? '已手动' : (it.confident ? '识别' : '低置信') }}</text>
						<view class="ps-item-edit" @click.stop="toggleExpand(it)">{{ expandedId === it.key ? '收起' : '修改' }}</view>
					</view>

					<view v-if="expandedId === it.key" class="ps-item-body">
						<text class="ps-sec">候选（点一下改选）</text>
						<view
							v-for="(c, ci) in it.candRows"
							:key="ci"
							class="ps-cand"
							:class="{ active: it.chosenId === c.id }"
							@click="pickCand(it, c)"
						>
							<view class="ps-cand-main">
								<text class="ps-cand-cn">{{ c.cn }}</text>
								<text class="ps-cand-en">{{ c.en }}</text>
							</view>
							<text class="ps-cand-score" :class="{ good: c.good }">{{ c.scoreText }}</text>
							<ak-icon v-if="it.chosenId === c.id" class="ps-cand-check" name="check-circle-success" size="30" />
						</view>
						<text v-if="!it.candRows.length" class="ps-warn">没找到能对上的名字。可以靠近一点、换个角度重拍；或在下面手动输入干员名。</text>

						<view class="ps-manual">
							<input class="ps-input" v-model="it.manualQuery" placeholder="识别不准？输入干员中文名 / 英文名修正" @input="onManualInput(it, $event)" />
							<view v-if="it.manualHits.length" class="ps-manual-list">
								<view v-for="(m, mi) in it.manualHits" :key="mi" class="ps-manual-item" @click="chooseManual(it, m)">
									<text class="ps-cand-cn">{{ m.cn }}</text>
									<text class="ps-cand-en">{{ m.en }}</text>
								</view>
							</view>
						</view>

						<view v-if="it.char">
							<text class="ps-sec">款式（精一 / 精二）</text>
							<view class="ps-seg">
								<view class="ps-seg-item" :class="{ active: it.elite === 1 }" @click="it.elite = 1">精一 · 纯色</view>
								<view class="ps-seg-item" :class="{ active: it.elite === 2 }" @click="it.elite = 2">精二 · 彩窗</view>
							</view>
							<text class="ps-hint">颜色初判：{{ it.eliteGuess === 2 ? '偏精二（下半多色/彩窗）' : '偏精一（下半纯色）' }}（不确定就按实际卡面选）</text>

							<text class="ps-sec">所属盒号（同名干员可能在多个盒里）</text>
							<text v-if="it.boxesLoading" class="ps-hint">正在加载盒号数据…</text>
							<text v-else-if="!it.boxes.length" class="ps-warn">没查到这位干员的盒号，请检查网络后重试，或换一位干员。</text>
							<view class="ps-boxes">
								<view
									v-for="(b, bi) in it.boxes"
									:key="bi"
									class="ps-box"
									:class="{ active: it.boxId === b.Box_id }"
									@click="it.boxId = b.Box_id"
								>
									<text class="ps-box-id">盒号 {{ b.Box_id }}</text>
									<text class="ps-box-type">{{ b.typeText }}</text>
								</view>
							</view>
							<view class="ps-item-actions">
								<text class="ps-link" @click="gotoSearchChar(it.char)">查该干员所在盒号 ›</text>
								<text v-if="it.boxId" class="ps-link" @click="gotoSearchBox(it.boxId)">查盒号 {{ it.boxId }} 内干员 ›</text>
							</view>
						</view>
					</view>
				</view>

				<!-- #ifndef MP-WEIXIN -->
				<view v-if="exportJson" class="ps-card">
					<text class="ps-sec">导出结果文件（JSON，含勾选的 {{ exportCount }} 条，供其他端导入）</text>
					<text class="ps-code" selectable>{{ exportJson }}</text>
					<button class="ps-btn ps-copy-btn" @click="saveExportJson">保存为 JSON 文件</button>
				</view>
				<!-- #endif -->
			</scroll-view>

			<text class="ps-fine">单机 OCR 识别 · 未接入任何大模型 · 图片不上传 · 结果仅供参考，请在点亮前核对并可手动修正</text>
			<text class="ps-ready-line">{{ readyText }}</text>
			<view class="ps-row ps-row-fixed">
				<button class="ps-btn" @click="resetAll">换一张</button>
				<button class="ps-btn primary" :disabled="!readyCount || busy" @click="applyLightBatch">{{ busy ? '写入中…' : ('点亮所选（' + readyCount + '）') }}</button>
			</view>
		</view>
	</view>
</template>

<script>
import { estimateElite } from './vision.js';
import { recognizeSoft } from './visionSoft.js';
import { locateCards } from './cardLocator.js';
import charDoc from '@/utils/charStyleData.js';
import { loadBoxes } from '@/utils/boxLoader.js';
import { buildResultJson, parseResultFile, lightItems } from './passCode.js';
import { isMpLoggedIn, pushShowcaseToAccount } from '@/utils/mpAccount.js';

const MIN_CROP = 56;

export default {
	data() {
		return {
			step: 'pick',
			imgPath: '',
			natW: 0,
			natH: 0,
			dispW: 0,
			dispH: 0,
			stageLeft: 0,
			stageTop: 0,
			// 多框：显示坐标（px），每个框 = 一张卡
			boxes: [],
			activeId: 0,
			nextBoxId: 1,
			gridMode: false,
			gridRows: 2,
			gridCols: 2,
			drag: { mode: '', sx: 0, sy: 0, boxId: 0, box: null },
			busy: false,
			autoBusy: false,
			autoHint: '',
			fromSearch: false,

			// 识别结果：每张卡一条，独立候选/精一精二/盒号
			items: [],
			expandedId: '',
			allChars: [],
			enToCn: {},
			importFileName: '',
			importError: '',
			importItems: [],
			importMissing: 0
		};
	},
	computed: {
		readyItems() {
			const out = [];
			for (let i = 0; i < this.items.length; i++) {
				const it = this.items[i];
				if (it && it.checked && it.char && it.boxId) out.push(it);
			}
			return out;
		},
		readyCount() {
			return this.readyItems.length;
		},
		readyText() {
			const n = this.readyCount;
			const total = this.items.length;
			if (!total) return '';
			if (!n) return '还没有勾选可点亮的条目：核对候选/补全盒号后点左侧勾选';
			return '将点亮 ' + n + ' 张：' + this.readyItems.map((it) => it.char.cn + (it.elite === 2 ? '·精二' : '·精一')).join('、');
		},
		allChecked() {
			if (!this.items.length) return false;
			for (let i = 0; i < this.items.length; i++) if (!this.items[i].checked) return false;
			return true;
		},
		uncheckedCount() {
			let n = 0;
			for (let i = 0; i < this.items.length; i++) if (!this.items[i].checked) n++;
			return n;
		},
		exportCount() {
			return this.readyCount;
		},
		exportJson() {
			const rows = this.readyItems.map((it) => ({
				en: it.char.en || it.char.cn,
				cn: it.char.cn,
				boxId: it.boxId,
				elite: it.elite === 2 ? 2 : 1
			}));
			return rows.length ? buildResultJson(rows) : '';
		},
		exportFileName() {
			return 'akpass-result-' + this.readyCount + '.json';
		},
		importPickCount() {
			let n = 0;
			for (let i = 0; i < this.importItems.length; i++) if (!this.importItems[i]._skip) n++;
			return n;
		}
	},
	onLoad(options) {
		// 从搜索页「识卡查询」进来：结果页的「查盒号」会直接跳回搜索页
		if (options && options.from === 'search') this.fromSearch = true;
		// 干员中文名 → 英文名清单（手动修正用）
		const chars = (charDoc && charDoc.chars) || {};
		const list = [];
		const enToCn = {};
		for (const cn in chars) {
			const row = chars[cn] || [];
			const en = row[0] || '';
			list.push({ cn, en });
			if (en) enToCn[String(en).toUpperCase()] = cn;
		}
		this.allChars = list;
		this.enToCn = enToCn;
	},
	methods: {
		choosePhoto() {
			// #ifdef H5
			// H5 / Windows(WebView2)：用原生 <input type=file> 最稳（uni.chooseMedia 在 H5 上
			// 不可靠、失败还会静默，之前表现就是点了没反应）
			this.pickImageDom();
			return;
			// #endif
			// #ifdef MP-WEIXIN
			this.pickImageWx();
			return;
			// #endif
			// 其它端（App 等）：走 uni.chooseImage，失败给提示不静默
			uni.chooseImage({
				count: 1,
				sizeType: ['original'],
				sourceType: ['album', 'camera'],
				success: (res) => {
					const p = res && res.tempFilePaths && res.tempFilePaths[0];
					if (p) this.loadPhoto(p);
				},
				fail: (err) => this.toastPickFail(err)
			});
		},
		toastPickFail(err) {
			const msg = String((err && (err.errMsg || err.message)) || '');
			if (/cancel/i.test(msg)) return;
			uni.showToast({ title: '打开相册失败' + (msg ? '：' + msg.slice(0, 40) : ''), icon: 'none', duration: 2600 });
		},
		pickImageDom() {
			try {
				const inp = document.createElement('input');
				inp.type = 'file';
				inp.accept = 'image/*';
				inp.style.position = 'fixed';
				inp.style.left = '-9999px';
				inp.style.top = '0';
				inp.addEventListener('change', () => {
					const f = inp.files && inp.files[0];
					try { inp.remove(); } catch (e) {}
					if (!f) return;
					if (this._imgObjUrl) {
						try { URL.revokeObjectURL(this._imgObjUrl); } catch (e) {}
					}
					let url = '';
					try {
						url = URL.createObjectURL(f);
						this._imgObjUrl = url;
					} catch (e) {
						uni.showToast({ title: '读取图片失败', icon: 'none' });
						return;
					}
					this.loadPhoto(url);
				});
				document.body.appendChild(inp);
				inp.click();
			} catch (e) {
				uni.showToast({ title: '当前环境不支持选择图片', icon: 'none' });
			}
		},
		pickImageWx() {
			// 微信受控隐私接口：后台「用户隐私保护指引」没声明相册/摄像头时会报 errno 112，
			// 这时不是代码问题，给明确指引而不是吐一串英文 errMsg
			const isScopeErr = (m) => /scope is not declared|privacy agreement|errno:\s*112/i.test(String(m || ''));
			const useChooseImage = (firstErr) => {
				uni.chooseImage({
					count: 1,
					sizeType: ['original'],
					sourceType: ['album', 'camera'],
					success: (res) => {
						const p = res && res.tempFilePaths && res.tempFilePaths[0];
						if (p) this.loadPhoto(p);
					},
					fail: (err2) => {
						const m2 = String((err2 && err2.errMsg) || '');
						if (/cancel/i.test(m2)) return;
						const m1 = String((firstErr && firstErr.errMsg) || '');
						if (isScopeErr(m2) || isScopeErr(m1) || (err2 && err2.errno === 112) || (firstErr && firstErr.errno === 112)) {
							uni.showModal({
								title: '相册权限未声明',
								content: '需要在微信公众平台 → 设置 → 服务内容声明 → 用户隐私保护指引 中补充「选中的照片或视频信息」（拍照还需「摄像头」）并提交更新，之后才能选图。现在可先在展柜手动点亮，或用「导入 JSON 文件」。',
								showCancel: false,
								confirmText: '我知道了'
							});
							return;
						}
						const detail = m2 || m1;
						uni.showToast({ title: '打开相册失败' + (detail ? '：' + detail.slice(0, 40) : ''), icon: 'none', duration: 2600 });
					}
				});
			};
			if (typeof wx !== 'undefined' && typeof wx.chooseMedia === 'function') {
				wx.chooseMedia({
					count: 1,
					mediaType: ['image'],
					sourceType: ['album', 'camera'],
					sizeType: ['original'],
					success: (res) => {
						const f = res && res.tempFiles && res.tempFiles[0];
						if (f && f.tempFilePath) this.loadPhoto(f.tempFilePath);
					},
					fail: (err) => {
						const m = String((err && err.errMsg) || '');
						if (/cancel/i.test(m)) return;
						// chooseMedia 失败（如基础库/隐私声明问题）回退旧接口再试一次
						useChooseImage(err);
					}
				});
			} else {
				useChooseImage(null);
			}
		},
		loadPhoto(path) {
			uni.showLoading({ title: '读取图片…', mask: true });
			uni.getImageInfo({
				src: path,
				success: (info) => {
					uni.hideLoading();
					const sys = uni.getSystemInfoSync();
					const maxW = Math.max(200, sys.windowWidth - 32);
					const maxH = Math.max(240, Math.floor(sys.windowHeight * 0.56));
					const nw = info.width || 1;
					const nh = info.height || 1;
					const scale = Math.min(maxW / nw, maxH / nh, 1);
					const dw = Math.max(60, Math.round(nw * scale));
					const dh = Math.max(60, Math.round(nh * scale));
					this.imgPath = info.path || path;
					this.natW = nw;
					this.natH = nh;
					this.dispW = dw;
					this.dispH = dh;
					// 默认一个框：居中、按通行证卡面长宽比（约 0.38）取最大
					let h = Math.round(dh * 0.88);
					let w = Math.round(h * 0.38);
					if (w > dw * 0.94) {
						w = Math.round(dw * 0.94);
						h = Math.round(w / 0.38);
					}
					if (h > dh * 0.96) h = Math.round(dh * 0.96);
					const x = Math.max(0, Math.round((dw - w) / 2));
					const y = Math.max(0, Math.round((dh - h) / 2));
					this.boxes = [{ id: this.nextBoxId++, x, y, w, h }];
					this.activeId = this.boxes[0].id;
					this.gridMode = false;
					this.items = [];
					this.expandedId = '';
					this.step = 'crop';
					this.busy = false;
					this.autoBusy = false;
					this.autoHint = '';
					this.$nextTick(() => this.measureStage());
				},
				fail: () => {
					uni.hideLoading();
					uni.showToast({ title: '图片读取失败', icon: 'none' });
				}
			});
		},
		measureStage() {
			uni.createSelectorQuery()
				.in(this)
				.select('.ps-crop-stage')
				.boundingClientRect((r) => {
					if (r) {
						this.stageLeft = r.left || 0;
						this.stageTop = r.top || 0;
					}
				})
				.exec();
		},

		// ---------------- 多框管理 ----------------
		boxStyle(b) {
			return {
				left: b.x + 'px',
				top: b.y + 'px',
				width: b.w + 'px',
				height: b.h + 'px'
			};
		},
		findBox(id) {
			for (let i = 0; i < this.boxes.length; i++) if (this.boxes[i].id === id) return this.boxes[i];
			return null;
		},
		updateBox(id, patch) {
			this.boxes = this.boxes.map((b) => (b.id === id ? { ...b, ...patch } : b));
		},
		setGridMode(on) {
			if (this.gridMode === !!on) return;
			if (on) {
				// 进入网格模式：把当前所有框收成一个「区域框」
				if (this.boxes.length > 1) {
					let x0 = this.dispW, y0 = this.dispH, x1 = 0, y1 = 0;
					for (let i = 0; i < this.boxes.length; i++) {
						const b = this.boxes[i];
						x0 = Math.min(x0, b.x);
						y0 = Math.min(y0, b.y);
						x1 = Math.max(x1, b.x + b.w);
						y1 = Math.max(y1, b.y + b.h);
					}
					const nb = { id: this.nextBoxId++, x: Math.max(0, Math.round(x0)), y: Math.max(0, Math.round(y0)), w: Math.round(x1 - x0), h: Math.round(y1 - y0) };
					this.boxes = [nb];
					this.activeId = nb.id;
				} else if (this.boxes.length === 1) {
					this.activeId = this.boxes[0].id;
				}
				this.gridMode = true;
			} else {
				this.gridMode = false;
			}
		},
		bumpGrid(which, d) {
			const key = which === 'rows' ? 'gridRows' : 'gridCols';
			const v = Math.max(1, Math.min(8, (this[key] || 1) + d));
			this[key] = v;
		},
		splitGrid() {
			const reg = this.boxes[0];
			if (!reg) return;
			const rows = Math.max(1, Math.min(8, this.gridRows));
			const cols = Math.max(1, Math.min(8, this.gridCols));
			const cw = reg.w / cols;
			const ch = reg.h / rows;
			if (cw < MIN_CROP * 0.5 || ch < MIN_CROP * 0.5) {
				uni.showToast({ title: '行列太多，框太小了', icon: 'none' });
				return;
			}
			const next = [];
			for (let r = 0; r < rows; r++) {
				for (let c = 0; c < cols; c++) {
					// 每格稍微内缩 2%，避免把邻卡的边 / 白色分隔带吃进来
					const insetX = cw * 0.02;
					const insetY = ch * 0.015;
					next.push({
						id: this.nextBoxId++,
						x: Math.round(reg.x + c * cw + insetX),
						y: Math.round(reg.y + r * ch + insetY),
						w: Math.round(cw - insetX * 2),
						h: Math.round(ch - insetY * 2)
					});
				}
			}
			this.boxes = next;
			this.activeId = next[0].id;
			this.gridMode = false;
			uni.showToast({ title: '已切成 ' + next.length + ' 个框，可逐张微调', icon: 'none' });
		},
		addBox() {
			if (this.gridMode) this.gridMode = false;
			const base = this.findBox(this.activeId) || this.boxes[this.boxes.length - 1];
			const w = base ? base.w : Math.round(this.dispW * 0.32);
			const h = base ? base.h : Math.round(this.dispH * 0.6);
			let x = base ? base.x + Math.round(w * 0.18) : Math.round((this.dispW - w) / 2);
			let y = base ? base.y + Math.round(h * 0.06) : Math.round((this.dispH - h) / 2);
			x = Math.max(0, Math.min(this.dispW - w, x));
			y = Math.max(0, Math.min(this.dispH - h, y));
			const nb = { id: this.nextBoxId++, x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
			this.boxes = this.boxes.concat([nb]);
			this.activeId = nb.id;
		},
		removeBox(id) {
			if (this.boxes.length <= 1) return;
			this.boxes = this.boxes.filter((b) => b.id !== id);
			if (this.activeId === id) this.activeId = this.boxes[this.boxes.length - 1].id;
		},
		removeActiveBox() {
			this.removeBox(this.activeId);
		},

		// ---------------- 自动框出卡牌（字标模板匹配 + 计数） ----------------
		// 用字标模板匹配找卡：识别到 N 张就生成 N 个框；一张都没找到则不动现有框，退回手动框选。
		async autoLocate() {
			if (this.autoBusy || this.busy) return;
			if (!this.imgPath || !this.natW || !this.natH) return;
			this.autoBusy = true;
			this.autoHint = '';
			uni.showLoading({ title: '正在找卡牌…', mask: true });
			try {
				// 读像素的长边：2080（= 520×4；内部再按 maxSide 520 做 4×4 区域平均，画布只做轻量缩小，锯齿少、小字标更稳）
				const READ_MAX = 2080;
				const rsc = Math.min(1, READ_MAX / Math.max(this.natW, this.natH));
				const outW = Math.max(16, Math.round(this.natW * rsc));
				const outH = Math.max(16, Math.round(this.natH * rsc));
				const px = await this.readFullPixels(outW, outH);
				// 让 loading 先渲染出来，再做重计算
				await new Promise((resolve) => setTimeout(resolve, 60));
				const found = locateCards(px, outW, outH, { maxSide: 520 });
				// found 的坐标是「读像素用的缩放画布」像素（outW×outH），不是原图像素
				this.applyAutoBoxes(found || [], outW, outH);
			} catch (e) {
				console.error('autoLocate failed', e);
				uni.hideLoading();
				this.autoBusy = false;
				this.autoHint = '自动找卡出错，请手动框出';
				uni.showToast({ title: '自动找卡出错，请手动框出', icon: 'none', duration: 2400 });
				return;
			}
			uni.hideLoading();
			this.autoBusy = false;
		},
		applyAutoBoxes(found, bufW, bufH) {
			// found 的坐标是读像素画布（bufW×bufH）像素 → 换算成显示坐标，和手动框同一套（display px）
			const kx = this.dispW / (bufW || this.natW);
			const ky = this.dispH / (bufH || this.natH);
			const next = [];
			for (let i = 0; i < found.length; i++) {
				const c = found[i];
				let w = Math.round(c.w * kx);
				let h = Math.round(c.h * ky);
				// 显示尺寸可能很小（合照里一张卡在屏幕上只有几十像素），但按原图比例读像素仍够清晰，不能套用 MIN_CROP
				if (w < 6 || h < 8) continue;
				w = Math.min(w, this.dispW);
				h = Math.min(h, this.dispH);
				let x = Math.round(c.x * kx);
				let y = Math.round(c.y * ky);
				x = Math.max(0, Math.min(this.dispW - w, x));
				y = Math.max(0, Math.min(this.dispH - h, y));
				next.push({ id: this.nextBoxId++, x, y, w, h });
			}
			if (!next.length) {
				// 没识别到：保留当前框（默认单框 / 手动框），退回手动框选
				this.autoHint = '没识别到卡牌，请手动框出';
				uni.showToast({ title: '没识别到卡牌，请手动框出', icon: 'none', duration: 2400 });
				return;
			}
			this.boxes = next;
			this.activeId = next[0].id;
			this.gridMode = false;
			this.autoHint = '已框出 ' + next.length + ' 张，可拖动微调后再识别';
			uni.showToast({ title: '已框出 ' + next.length + ' 张卡牌', icon: 'none', duration: 2000 });
			this.$nextTick(() => this.measureStage());
		},
		// 读整张图（缩放后）的像素：H5 / App 走 canvas drawImage，微信走离屏 canvas
		async readFullPixels(outW, outH) {
			const t = { sx: 0, sy: 0, sw: this.natW, sh: this.natH, outW, outH, inner: null };
			// #ifdef MP-WEIXIN
			const canvas = wx.createOffscreenCanvas({ type: '2d', width: outW, height: outH });
			const ctx = canvas.getContext('2d');
			const img = canvas.createImage();
			await new Promise((resolve, reject) => {
				img.onload = resolve;
				img.onerror = reject;
				img.src = this.imgPath;
			});
			ctx.drawImage(img, 0, 0, img.width || this.natW, img.height || this.natH, 0, 0, outW, outH);
			return ctx.getImageData(0, 0, outW, outH).data;
			// #endif
			// #ifdef APP-PLUS
			let img = null;
			let err = null;
			try {
				const dataUrl = await this.withTimeout(this.readAppImageDataUrl(), 15000, 'read data url timeout');
				img = await this.loadDomImage(dataUrl, 12000);
			} catch (e) {
				err = e;
				console.error('readFullPixels app dataUrl path failed', e);
			}
			if (!img) {
				try {
					img = await this.loadDomImage(this.imgPath, 8000);
				} catch (e) {
					err = err || e;
				}
			}
			if (!img) throw new Error('图片加载失败' + (err && err.message ? '：' + err.message : ''));
			const arr = this.readViaLoadedImage(img, [t]);
			return arr[0].px;
			// #endif
			// #ifdef H5
			const img = await this.loadDomImage(this.imgPath, 12000);
			const arr = this.readViaLoadedImage(img, [t]);
			return arr[0].px;
			// #endif
		},

		// ---------------- 框选手势（作用于当前选中的框） ----------------
		cornerMode(r, x, y, near) {
			const n = near || 34;
			if (Math.abs(x - r.x) <= n && Math.abs(y - r.y) <= n) return 'tl';
			if (Math.abs(x - (r.x + r.w)) <= n && Math.abs(y - r.y) <= n) return 'tr';
			if (Math.abs(x - r.x) <= n && Math.abs(y - (r.y + r.h)) <= n) return 'bl';
			if (Math.abs(x - (r.x + r.w)) <= n && Math.abs(y - (r.y + r.h)) <= n) return 'br';
			return '';
		},
		onTouchStart(e) {
			this.measureStage();
			const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
			if (!t) return;
			const x = t.clientX - this.stageLeft;
			const y = t.clientY - this.stageTop;
			let hit = null;
			// 活动框的四角优先（方便缩放手柄叠在别的框上时也能拖到）
			const act = this.findBox(this.activeId);
			if (act) {
				const cm = this.cornerMode(act, x, y, 34);
				if (cm) hit = { id: act.id, mode: cm };
			}
			if (!hit) {
				// 从最上层（后加的）往下找命中的框
				for (let i = this.boxes.length - 1; i >= 0; i--) {
					const r = this.boxes[i];
					if (x >= r.x - 8 && x <= r.x + r.w + 8 && y >= r.y - 8 && y <= r.y + r.h + 8) {
						hit = { id: r.id, mode: this.cornerMode(r, x, y, 24) || 'move' };
						break;
					}
				}
			}
			if (!hit) {
				this.drag = { mode: '', sx: 0, sy: 0, boxId: 0, box: null };
				return;
			}
			this.activeId = hit.id;
			const r = this.findBox(hit.id);
			this.drag = { mode: hit.mode, sx: x, sy: y, boxId: hit.id, box: { x: r.x, y: r.y, w: r.w, h: r.h } };
		},
		onTouchMove(e) {
			const m = this.drag.mode;
			if (!m || !this.drag.box) return;
			const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
			if (!t) return;
			const x = t.clientX - this.stageLeft;
			const y = t.clientY - this.stageTop;
			const dx = x - this.drag.sx;
			const dy = y - this.drag.sy;
			const b = this.drag.box;
			const W = this.dispW;
			const H = this.dispH;
			let r = { x: b.x, y: b.y, w: b.w, h: b.h };
			if (m === 'move') {
				r.x = Math.min(W - r.w, Math.max(0, b.x + dx));
				r.y = Math.min(H - r.h, Math.max(0, b.y + dy));
			} else {
				let l = b.x;
				let tp = b.y;
				let rt = b.x + b.w;
				let bt = b.y + b.h;
				if (m === 'tl' || m === 'bl') l = Math.min(rt - MIN_CROP, Math.max(0, b.x + dx));
				if (m === 'tr' || m === 'br') rt = Math.max(l + MIN_CROP, Math.min(W, b.x + b.w + dx));
				if (m === 'tl' || m === 'tr') tp = Math.min(bt - MIN_CROP, Math.max(0, b.y + dy));
				if (m === 'bl' || m === 'br') bt = Math.max(tp + MIN_CROP, Math.min(H, b.y + b.h + dy));
				r = { x: l, y: tp, w: rt - l, h: bt - tp };
			}
			this.updateBox(this.drag.boxId, { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h) });
		},
		onTouchEnd() {
			this.drag = { mode: '', sx: 0, sy: 0, boxId: 0, box: null };
		},

		// ---------------- 读像素 + 识别（一次读多框） ----------------
		// 裁框外扩 12%：网格切分/手画框经常把名字首尾一两个字母切在框外，外扩后能把被切的字母找回来；
		// 同时把「紧框」坐标传给识别引擎（inner），引擎会跑「扩边视图 + 紧框视图」两份并取高分。
		async readBoxesPixels(boxList) {
			const kx = this.natW / this.dispW;
			const ky = this.natH / this.dispH;
			// 输出尺寸：长边不超过 1400，够名字行 ≥ 40px 又不会让 getImageData 太大
			const MAXSIDE = 1400;
			const EXPAND = 0.12;
			const targets = boxList.map((r) => {
				const bx = r.x * kx;
				const by = r.y * ky;
				const bw = Math.max(8, r.w * kx);
				const bh = Math.max(8, r.h * ky);
				const mx = bw * EXPAND;
				const my = bh * EXPAND;
				const ex0 = Math.max(0, Math.floor(bx - mx));
				const ey0 = Math.max(0, Math.floor(by - my));
				const ex1 = Math.min(this.natW, Math.ceil(bx + bw + mx));
				const ey1 = Math.min(this.natH, Math.ceil(by + bh + my));
				const sw = Math.max(8, ex1 - ex0);
				const sh = Math.max(8, ey1 - ey0);
				const sc = Math.min(1, MAXSIDE / Math.max(sw, sh));
				const outW = Math.max(16, Math.round(sw * sc));
				const outH = Math.max(16, Math.round(sh * sc));
				// 紧框在裁片里的位置（裁片像素坐标）
				const ix0 = Math.max(0, Math.min(outW - 8, Math.round((bx - ex0) * sc)));
				const iy0 = Math.max(0, Math.min(outH - 8, Math.round((by - ey0) * sc)));
				const ix1 = Math.max(ix0 + 8, Math.min(outW, Math.round((bx + bw - ex0) * sc)));
				const iy1 = Math.max(iy0 + 8, Math.min(outH, Math.round((by + bh - ey0) * sc)));
				return {
					sx: ex0,
					sy: ey0,
					sw,
					sh,
					outW,
					outH,
					inner: { x: ix0, y: iy0, w: ix1 - ix0, h: iy1 - iy0 }
				};
			});
			const out = [];
			// #ifdef MP-WEIXIN
			for (let i = 0; i < targets.length; i++) {
				const t = targets[i];
				const canvas = wx.createOffscreenCanvas({ type: '2d', width: t.outW, height: t.outH });
				const ctx = canvas.getContext('2d');
				const img = canvas.createImage();
				await new Promise((resolve, reject) => {
					img.onload = resolve;
					img.onerror = reject;
					img.src = this.imgPath;
				});
				ctx.drawImage(img, t.sx, t.sy, t.sw, t.sh, 0, 0, t.outW, t.outH);
				out.push({ px: ctx.getImageData(0, 0, t.outW, t.outH).data, w: t.outW, h: t.outH, inner: t.inner });
			}
			// #endif
			// #ifdef APP-PLUS
			// App 端 WebView 里 <img> 直接加载本地路径可能失败，也可能被当成跨源把 canvas 标脏、getImageData 直接抛错。
			// 所以先用 plus.io 把文件读成 dataURL 再画（dataURL 不会标脏 canvas），失败才退回本地路径直连。
			let appImg = null;
			let appErr = null;
			try {
				const dataUrl = await this.withTimeout(this.readAppImageDataUrl(), 15000, 'read data url timeout');
				appImg = await this.loadDomImage(dataUrl, 12000);
			} catch (e) {
				appErr = e;
				console.error('readBoxesPixels app dataUrl path failed', e);
			}
			if (!appImg) {
				try {
					appImg = await this.loadDomImage(this.imgPath, 8000);
				} catch (e) {
					appErr = appErr || e;
					console.error('readBoxesPixels app file path failed', e);
				}
			}
			if (!appImg) {
				throw new Error('图片加载失败' + (appErr && appErr.message ? '：' + appErr.message : ''));
			}
			const arrApp = this.readViaLoadedImage(appImg, targets);
			for (let i = 0; i < arrApp.length; i++) out.push(arrApp[i]);
			// #endif
			// #ifdef H5
			const img = await this.loadDomImage(this.imgPath, 12000);
			const arr = this.readViaLoadedImage(img, targets);
			for (let i = 0; i < arr.length; i++) out.push(arr[i]);
			// #endif
			return out;
		},
		withTimeout(p, ms, msg) {
			return new Promise((resolve, reject) => {
				let done = false;
				const timer = setTimeout(() => {
					if (done) return;
					done = true;
					reject(new Error(msg || 'timeout'));
				}, ms);
				p.then(
					(v) => {
						if (done) return;
						done = true;
						clearTimeout(timer);
						resolve(v);
					},
					(e) => {
						if (done) return;
						done = true;
						clearTimeout(timer);
						reject(e);
					}
				);
			});
		},
		loadDomImage(src, timeoutMs) {
			return new Promise((resolve, reject) => {
				const img = new Image();
				let done = false;
				const timer = setTimeout(() => {
					if (done) return;
					done = true;
					reject(new Error('image load timeout'));
				}, timeoutMs || 12000);
				img.onload = () => {
					if (done) return;
					done = true;
					clearTimeout(timer);
					resolve(img);
				};
				img.onerror = () => {
					if (done) return;
					done = true;
					clearTimeout(timer);
					reject(new Error('image load failed'));
				};
				img.src = src;
			});
		},
		readViaLoadedImage(img, targets) {
			const cvs = document.createElement('canvas');
			const ctx = cvs.getContext('2d');
			if (!ctx) throw new Error('canvas 2d context unavailable');
			const arr = [];
			for (let i = 0; i < targets.length; i++) {
				const t = targets[i];
				cvs.width = t.outW;
				cvs.height = t.outH;
				ctx.drawImage(img, t.sx, t.sy, t.sw, t.sh, 0, 0, t.outW, t.outH);
				arr.push({ px: ctx.getImageData(0, 0, t.outW, t.outH).data, w: t.outW, h: t.outH, inner: t.inner });
			}
			return arr;
		},
		// App 端把本地图片读成 dataURL（避免 file:// 把 canvas 标脏 / 加载不出）
		readAppImageDataUrl() {
			return new Promise((resolve, reject) => {
				// #ifdef APP-PLUS
				try {
					if (this._pxDataUrl && this._pxDataUrlPath === this.imgPath) {
						resolve(this._pxDataUrl);
						return;
					}
					if (typeof plus === 'undefined' || !plus.io) {
						reject(new Error('plus.io unavailable'));
						return;
					}
					const raw = String(this.imgPath || '');
					if (!raw) {
						reject(new Error('empty image path'));
						return;
					}
					// 不同 Android 版本/选图来源返回的 path 形态不一样：原样、补 file://、去 file:// 各试一遍
					const cands = [raw];
					if (raw.charAt(0) === '/') cands.push('file://' + raw);
					if (raw.indexOf('file://') === 0) cands.push(raw.slice(7));
					// _doc/xxx 这类 App 相对路径：再补一个转成绝对路径的候选
					try {
						if (typeof plus.io.convertLocalFileSystemURL === 'function') {
							const abs = plus.io.convertLocalFileSystemURL(raw);
							if (abs && cands.indexOf(abs) < 0) cands.push(abs);
							if (abs && abs.charAt(0) === '/' && cands.indexOf('file://' + abs) < 0) cands.push('file://' + abs);
						}
					} catch (e3) {}
					const tryNext = (i) => {
						if (i >= cands.length) {
							reject(new Error('resolve url failed'));
							return;
						}
						plus.io.resolveLocalFileSystemURL(
							cands[i],
							(entry) => {
								entry.file(
									(file) => {
										const fr = new plus.io.FileReader();
										fr.onloadend = (ev) => {
											const r = (ev && ev.target && ev.target.result) || fr.result;
											const url = this.normalizeDataUrl(r);
											if (url) {
												this._pxDataUrl = url;
												this._pxDataUrlPath = this.imgPath;
												resolve(url);
											} else {
												tryNext(i + 1);
											}
										};
										fr.onerror = () => tryNext(i + 1);
										try {
											fr.readAsDataURL(file);
										} catch (e2) {
											tryNext(i + 1);
										}
									},
									() => tryNext(i + 1)
								);
							},
							() => tryNext(i + 1)
						);
					};
					tryNext(0);
				} catch (e) {
					reject(e);
				}
				// #endif
			});
		},
		// plus.io.FileReader 在某些机型返回纯 base64（不带 data: 前缀），这里补齐
		normalizeDataUrl(r) {
			const s = String(r || '');
			if (!s) return '';
			if (/^data:/i.test(s)) return s;
			let mime = 'image/jpeg';
			const m = /\.(png|jpe?g|webp|gif|bmp)(?:[?#]|$)/i.exec(String(this.imgPath || ''));
			if (m) {
				const e = m[1].toLowerCase();
				if (e === 'png') mime = 'image/png';
				else if (e === 'webp') mime = 'image/webp';
				else if (e === 'gif') mime = 'image/gif';
				else if (e === 'bmp') mime = 'image/bmp';
			}
			return 'data:' + mime + ';base64,' + s.replace(/^base64,/i, '');
		},
		// 单张卡的识别：灰度模板相关（visionSoft.js），返回候选列表 + 颜色初判
		recognizeOne(px, w, h, inner) {
			let res = null;
			try {
				res = recognizeSoft(px, w, h, { inner: inner || null });
			} catch (e) {
				console.error('recognizeSoft failed', e);
				res = { candidates: [], confident: false };
			}
			const rows = [];
			const seen = {};
			const cands = (res && res.candidates) || [];
			for (let i = 0; i < cands.length && rows.length < 8; i++) {
				const c = cands[i];
				if (!c || !c.cn || seen[c.cn]) continue;
				seen[c.cn] = 1;
				rows.push({
					id: c.key + '|' + c.en,
					cn: c.cn,
					en: c.en,
					score: 1 - c.score, // 旧字段语义保留：越小越可信
					raw: c.score,
					good: c.score >= 0.46,
					scoreText: Math.round(c.score * 100) + '%'
				});
			}
			let elite = 1;
			try {
				const area = inner && inner.w >= 8 && inner.h >= 8 ? inner : { x: 0, y: 0, w, h };
				const el = estimateElite(px, w, h, area);
				elite = el && el.elite === 2 ? 2 : 1;
			} catch (e) {}
			return { candRows: rows, eliteGuess: elite, confident: !!(res && res.confident) };
		},
		async runRecognize() {
			if (this.busy || !this.boxes.length) return;
			this.busy = true;
			uni.showLoading({ title: '识别中…', mask: true });
			try {
				const boxList = this.boxes.slice();
				const shots = await this.readBoxesPixels(boxList);
				const items = [];
				const stamp = Date.now();
				for (let i = 0; i < shots.length; i++) {
					const s = shots[i];
					if (!s || !s.px) continue;
					if (shots.length > 1) {
						uni.showLoading({ title: '识别中 ' + (i + 1) + '/' + shots.length, mask: true });
						// 让出一帧，大图多框时进度和界面不会僵住
						await new Promise((resolve) => setTimeout(resolve, 0));
					}
					const r = this.recognizeOne(s.px, s.w, s.h, s.inner);
					items.push({
						key: 'it' + (i + 1) + '_' + stamp,
						boxIndex: i + 1,
						// 只有常规近拍路径通过（confident）才默认勾选；兜底候选默认不勾，等人工核对
						checked: !!r.confident,
						confident: r.confident,
						candRows: r.candRows,
						chosenId: '',
						manual: false,
						char: null,
						eliteGuess: r.eliteGuess,
						elite: r.eliteGuess,
						boxes: [],
						boxesLoading: false,
						boxId: '',
						manualQuery: '',
						manualHits: []
					});
				}
				this.items = items;
				// 只有高置信（达到 CONF_MIN）才把首位候选当作识别结果预选；
				// 低置信一律显示「未识别」，候选只放在展开列表里供人工核对——避免把挂件/宣传图上的
				// 竖排 RHODES ISLAND / LUO XIAOHEI 之类硬凑成某个干员名（例如误显示成「艾拉」）。
				for (let i = 0; i < this.items.length; i++) {
					const it = this.items[i];
					if (it.confident && it.candRows.length) this.pickCand(it, it.candRows[0], true);
				}
				uni.hideLoading();
				if (!this.items.length) {
					uni.showToast({ title: '框内没读到卡片，请调整框后重试', icon: 'none' });
					this.busy = false;
					return;
				}
				// 单张卡直接展开编辑；多张时默认收起列表，没识别出名字的那条自动展开
				if (this.items.length === 1) {
					this.expandedId = this.items[0].key;
				} else {
					let firstBad = null;
					for (let i = 0; i < this.items.length; i++) {
						if (!this.items[i].confident) { firstBad = this.items[i]; break; }
					}
					this.expandedId = firstBad ? firstBad.key : '';
				}
				this.step = 'result';
			} catch (e) {
				console.error('recognize failed', e);
				uni.hideLoading();
				const why = String((e && e.message) || e || '').slice(0, 24);
				uni.showToast({ title: '识别出错' + (why ? '：' + why : '，请重试或换一张'), icon: 'none', duration: 3000 });
			}
			this.busy = false;
		},

		// ---------------- 结果确认（按条） ----------------
		pickCand(item, c, auto) {
			item.chosenId = c.id;
			item.manual = !auto; // 非 auto 是用户点选的候选，按人工确认处理
			item.char = { cn: c.cn, en: c.en };
			item.manualHits = [];
			if (!auto) item.checked = true;
			this.loadBoxesFor(item, c.cn);
		},
		chooseManual(item, m) {
			item.chosenId = 'manual|' + m.cn;
			item.manual = true;
			item.char = { cn: m.cn, en: m.en };
			item.manualHits = [];
			item.manualQuery = '';
			item.checked = true;
			this.loadBoxesFor(item, m.cn);
		},
		onManualInput(item, e) {
			const q = String((e && e.detail && e.detail.value) || item.manualQuery || '').trim();
			item.manualQuery = q;
			if (!q) {
				item.manualHits = [];
				return;
			}
			const up = q.toUpperCase();
			const hits = [];
			for (let i = 0; i < this.allChars.length; i++) {
				const c = this.allChars[i];
				if (c.cn.indexOf(q) >= 0 || String(c.en || '').toUpperCase().indexOf(up) >= 0) {
					hits.push(c);
					if (hits.length >= 12) break;
				}
			}
			item.manualHits = hits;
		},
		toggleChecked(it) {
			it.checked = !it.checked;
		},
		toggleAll() {
			const on = !this.allChecked;
			for (let i = 0; i < this.items.length; i++) this.items[i].checked = on;
		},
		toggleExpand(it) {
			this.expandedId = this.expandedId === it.key ? '' : it.key;
		},
		// 整包盒号只取一次（多条结果并发加载时不能发 N 次请求）
		ensureBoxData() {
			if (this._boxData && this._boxData.length) return Promise.resolve(this._boxData);
			if (this._boxLoadPromise) return this._boxLoadPromise;
			this._boxLoadPromise = loadBoxes()
				.then((res) => {
					this._boxLoadPromise = null;
					const arr = (res && res.data) || null;
					if (arr) this._boxData = arr;
					return arr;
				})
				.catch(() => {
					this._boxLoadPromise = null;
					return null;
				});
			return this._boxLoadPromise;
		},
		async loadBoxesFor(item, cn) {
			const seq = (item._boxSeq = (item._boxSeq || 0) + 1);
			item.boxes = [];
			item.boxId = '';
			item.boxesLoading = true;
			try {
				const arr = await this.ensureBoxData();
				if (item._boxSeq !== seq) return; // 已经切到别的候选，丢弃过期结果
				if (!arr) return;
				const list = [];
				for (let i = 0; i < arr.length; i++) {
					const b = arr[i];
					if (!b) continue;
					let has = false;
					for (let k = 1; k <= 8; k++) {
						const c = b['character' + k];
						const nm = c && (typeof c === 'string' ? c : c.name);
						if (nm === cn) {
							has = true;
							break;
						}
					}
					if (has) list.push({ Box_id: b.Box_id, typeText: this.boxTypeText(b.Box_type) });
				}
				// 常规系列（有精一/精二两款的盒）排前面
				list.sort((a, b) => {
					const ra = a.typeText === '常规系列' ? 0 : 1;
					const rb = b.typeText === '常规系列' ? 0 : 1;
					return ra - rb;
				});
				if (item._boxSeq !== seq) return;
				item.boxes = list;
				item.boxId = list.length ? list[0].Box_id : '';
			} catch (e) {
				if (item._boxSeq !== seq) return;
				item.boxes = [];
				item.boxId = '';
			} finally {
				if (item._boxSeq === seq) item.boxesLoading = false;
			}
		},
		boxTypeText(t) {
			const m = {
				ambience: '联动/氛围款',
				cooperation: '联动款',
				special: '特殊款',
				whitelist: '合作款'
			};
			return (t && m[t]) || '常规系列';
		},
		// 跳去搜索页查干员所在盒 / 查盒号内干员
		gotoSearchChar(ch) {
			if (!ch || !ch.cn) return;
			uni.setStorageSync('searchCharacterName', ch.cn);
			this.goSearch();
		},
		gotoSearchBox(boxId) {
			const id = String(boxId || '').trim();
			if (!id) return;
			uni.setStorageSync('scannedBoxId', id);
			this.goSearch();
		},
		goSearch() {
			if (this.fromSearch) {
				uni.navigateBack({ delta: 1 });
				return;
			}
			// 不是从搜索页进来的：直接重启到搜索页（Search.onLoad 会消费上面的暂存）
			uni.reLaunch({ url: '/pages/Search/Search' });
		},
		async applyLightBatch() {
			if (this.busy) return;
			const picks = this.readyItems.map((it) => ({
				en: it.char.en || it.char.cn,
				cn: it.char.cn,
				boxId: it.boxId,
				elite: it.elite === 2 ? 2 : 1
			}));
			if (!picks.length) return;
			this.busy = true;
			try {
				let owned = uni.getStorageSync('ownedCharacters') || {};
				if (!owned || typeof owned !== 'object' || Array.isArray(owned)) owned = {};
				const r = lightItems(owned, picks);
				uni.setStorageSync('ownedCharacters', r.owned);
				uni.setStorageSync('passScanAppliedAt', Date.now());
				// 已登录账号则顺手把展柜推上云端（未登录安静跳过）
				const up = await this.uploadShowcaseToCloud();
				const parts = ['已点亮 ' + r.added.length + ' 条'];
				if (r.already.length) parts.push('已有 ' + r.already.length + ' 条');
				if (r.failed.length) parts.push('失败 ' + r.failed.length);
				if (up && up.ok) parts.push('已上传云端');
				else if (up && up.guest) parts.push('未登录账号，仅存本机');
				else parts.push('云端上传失败，已存本机');
				uni.showToast({ title: parts.join('，'), icon: 'none', duration: 2600 });
				setTimeout(() => {
					uni.navigateBack({ delta: 1 });
				}, 1300);
			} catch (e) {
				console.error('applyLightBatch failed', e);
				uni.showToast({ title: '写入展柜失败', icon: 'none' });
			}
			this.busy = false;
		},
		// 展柜数据推给账号云端；未登录返回 {ok:false, guest:true}，网络失败返回 {ok:false}
		async uploadShowcaseToCloud() {
			if (!isMpLoggedIn()) return { ok: false, guest: true };
			try {
				const owned = uni.getStorageSync('ownedCharacters') || {};
				const wanted = uni.getStorageSync('wantedCharacters') || [];
				const trade = uni.getStorageSync('tradeCharacters') || {};
				const ach = uni.getStorageSync('unlockedAchievements') || [];
				const r = await pushShowcaseToAccount({ owned, wanted, trade, ach });
				return r || { ok: false };
			} catch (e) {
				console.error('uploadShowcaseToCloud failed', e);
				return { ok: false };
			}
		},
		// ---------------- 导入 JSON 结果文件 / 导出 JSON ----------------
		openImport() {
			this.importFileName = '';
			this.importError = '';
			this.importItems = [];
			this.importMissing = 0;
			this.step = 'import';
		},
		backToPick() {
			this.step = 'pick';
		},
		pickImportFile() {
			// #ifdef MP-WEIXIN
			if (typeof wx !== 'undefined' && typeof wx.chooseMessageFile === 'function') {
				wx.chooseMessageFile({
					count: 1,
					type: 'file',
					extension: ['json'],
					success: (res) => {
						const f = res && res.tempFiles && res.tempFiles[0];
						if (!f) return;
						this.importFileName = f.name || 'result.json';
						try {
							const fs = wx.getFileSystemManager();
							const data = fs.readFileSync(f.path, 'utf8');
							this.handleImportText(data);
						} catch (e) {
							this.importError = '读取文件失败，请确认是 UTF-8 的 JSON 文件';
							this.importItems = [];
							this.importMissing = 0;
						}
					},
					fail: (err) => {
						const m = String((err && err.errMsg) || '');
						if (/cancel/i.test(m)) return;
						uni.showToast({ title: '选择文件失败：' + m.slice(0, 40), icon: 'none', duration: 2600 });
					}
				});
			} else {
				this.importError = '当前微信版本不支持选择文件，请升级微信后重试';
			}
			return;
			// #endif
			// #ifndef MP-WEIXIN
			try {
				const inp = document.createElement('input');
				inp.type = 'file';
				inp.accept = '.json,application/json';
				inp.style.position = 'fixed';
				inp.style.left = '-9999px';
				inp.style.top = '0';
				inp.addEventListener('change', () => {
					const f = inp.files && inp.files[0];
					try { inp.remove(); } catch (e) {}
					if (!f) return;
					this.importFileName = f.name || 'result.json';
					const reader = new FileReader();
					reader.onload = () => {
						this.handleImportText(String(reader.result || ''));
					};
					reader.onerror = () => {
						this.importError = '读取文件失败，请确认文件可读';
						this.importItems = [];
						this.importMissing = 0;
					};
					reader.readAsText(f);
				});
				document.body.appendChild(inp);
				inp.click();
			} catch (e) {
				this.importError = '当前环境不支持选择文件';
			}
			// #endif
		},
		handleImportText(text) {
			const res = parseResultFile(text, { enToCn: this.enToCn });
			if (!res.ok) {
				this.importError = res.error || '解析失败';
				this.importItems = [];
				this.importMissing = 0;
				return;
			}
			let missing = 0;
			const rows = res.items.map((it) => {
				const cn = it.cn || this.enToCn[String(it.en || '').toUpperCase()] || '';
				const skip = !cn;
				if (skip) missing++;
				return { ...it, cn, _skip: skip };
			});
			this.importError = '';
			this.importMissing = missing;
			this.importItems = rows;
		},
		toggleImportItem(i) {
			const it = this.importItems[i];
			if (!it) return;
			if (!it.cn) return;
			it._skip = !it._skip;
			this.importItems = this.importItems.slice();
		},
		async applyImport() {
			if (this.busy) return;
			const picked = this.importItems.filter((it) => it && !it._skip && it.cn);
			if (!picked.length) return;
			this.busy = true;
			try {
				let owned = uni.getStorageSync('ownedCharacters') || {};
				if (!owned || typeof owned !== 'object' || Array.isArray(owned)) owned = {};
				const r = lightItems(owned, picked);
				uni.setStorageSync('ownedCharacters', r.owned);
				uni.setStorageSync('passScanAppliedAt', Date.now());
				// 通过账号系统上传云端保存
				const up = await this.uploadShowcaseToCloud();
				const parts = ['已点亮 ' + r.added.length + ' 条'];
				if (r.already.length) parts.push('已有 ' + r.already.length + ' 条');
				if (r.failed.length) parts.push('失败 ' + r.failed.length);
				if (up && up.ok) parts.push('已上传云端');
				else if (up && up.guest) parts.push('未登录账号，仅存本机');
				else parts.push('云端上传失败，已存本机');
				uni.showToast({ title: parts.join('，'), icon: 'none', duration: 2600 });
				setTimeout(() => {
					uni.navigateBack({ delta: 1 });
				}, 1500);
			} catch (e) {
				console.error('applyImport failed', e);
				uni.showToast({ title: '写入展柜失败', icon: 'none' });
			}
			this.busy = false;
		},
		saveExportJson() {
			const text = this.exportJson;
			if (!text) return;
			const fname = this.exportFileName;
			// #ifdef H5
			try {
				const blob = new Blob([text], { type: 'application/json' });
				const url = URL.createObjectURL(blob);
				const a = document.createElement('a');
				a.href = url;
				a.download = fname;
				a.style.display = 'none';
				document.body.appendChild(a);
				a.click();
				// 不要马上 revoke：部分浏览器（含 WebView）还没把 Blob 读走就被取消，下载会变成 canceled
				setTimeout(() => {
					try { a.remove(); URL.revokeObjectURL(url); } catch (e) {}
				}, 60000);
				uni.showToast({ title: '已导出 ' + fname, icon: 'none' });
			} catch (e) {
				uni.showToast({ title: '导出失败，可长按上方文本复制', icon: 'none' });
			}
			// #endif
			// #ifdef APP-PLUS
			try {
				plus.io.resolveLocalFileSystemURL('_documents/', (root) => {
					root.getFile(fname, { create: true }, (entry) => {
						entry.createWriter((w) => {
							w.onwrite = () => {
								uni.showToast({ title: '已保存到 _documents/' + fname, icon: 'none', duration: 2400 });
							};
							w.onerror = () => {
								uni.showToast({ title: '写入文件失败', icon: 'none' });
							};
							w.write(text);
						});
					}, () => {
						uni.showToast({ title: '创建文件失败', icon: 'none' });
					});
				}, () => {
					uni.showToast({ title: '打开目录失败', icon: 'none' });
				});
			} catch (e) {
				uni.showToast({ title: '导出失败，可长按上方文本复制', icon: 'none' });
			}
			// #endif
		},
		resetAll() {
			this.step = 'pick';
			this.imgPath = '';
			this.boxes = [];
			this.activeId = 0;
			this.items = [];
			this.expandedId = '';
			this.busy = false;
			this.autoBusy = false;
			this.autoHint = '';
		}
	}
};
</script>

<style scoped>
.ps-page {
	min-height: 100vh;
	background: #f5f6f8;
	padding: 20rpx 24rpx 40rpx;
	box-sizing: border-box;
}
.ps-head {
	display: flex;
	flex-direction: column;
	margin-bottom: 20rpx;
}
.ps-title {
	font-size: 36rpx;
	font-weight: 700;
	color: #222;
}
.ps-sub {
	font-size: 24rpx;
	color: #888;
	margin-top: 8rpx;
	line-height: 1.5;
}
.ps-pick {
	display: flex;
	flex-direction: column;
	align-items: center;
	padding-top: 40rpx;
}
.ps-pick-btn {
	width: 80%;
	height: 180rpx;
	border-radius: 24rpx;
	background: #fff;
	border: 2rpx dashed #c9ccd4;
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	margin-bottom: 30rpx;
}
.ps-pick-icon {
	width: 76rpx;
	height: 76rpx;
}
.ps-pick-text {
	font-size: 30rpx;
	color: #333;
	margin-top: 10rpx;
}
.ps-tip {
	width: 80%;
	font-size: 24rpx;
	color: #999;
	line-height: 1.7;
}
.ps-import-entry {
	display: flex;
	flex-direction: row;
	align-items: center;
	padding: 14rpx 28rpx;
	border-radius: 999rpx;
	background: #fff;
	border: 1rpx solid #e2e4ea;
	margin-bottom: 26rpx;
}
.ps-import-icon {
	width: 36rpx;
	height: 36rpx;
	margin-right: 10rpx;
}
.ps-import-text {
	font-size: 28rpx;
	color: #333;
}
.ps-file-pick {
	display: flex;
	flex-direction: row;
	align-items: center;
	justify-content: center;
	padding: 26rpx 24rpx;
	margin: 14rpx 0 6rpx;
	border-radius: 18rpx;
	background: #fff;
	border: 2rpx dashed #c9ccd4;
}
.ps-file-name {
	font-size: 28rpx;
	color: #333;
	max-width: 70%;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}
.ps-import {
	display: flex;
	flex-direction: column;
}
.ps-textarea {
	width: 100%;
	min-height: 180rpx;
	box-sizing: border-box;
	background: #fff;
	border: 2rpx solid #e5e7eb;
	border-radius: 16rpx;
	padding: 18rpx 20rpx;
	font-size: 26rpx;
	color: #333;
	line-height: 1.5;
	margin: 14rpx 0 6rpx;
	word-break: break-all;
}
.ps-import-card {
	margin-top: 20rpx;
}
.ps-code {
	display: block;
	font-size: 24rpx;
	color: #334155;
	background: #f1f5f9;
	border-radius: 12rpx;
	padding: 16rpx;
	line-height: 1.5;
	word-break: break-all;
	margin-bottom: 16rpx;
}
.ps-copy-btn {
	margin: 0;
}
.ps-notice {
	width: 100%;
	box-sizing: border-box;
	margin-top: 26rpx;
	padding: 22rpx 24rpx;
	border-radius: 18rpx;
	background: #fffaf0;
	border: 2rpx solid #fde8b8;
}
.ps-notice-title {
	display: block;
	font-size: 26rpx;
	font-weight: 700;
	color: #92400e;
	margin-bottom: 10rpx;
}
.ps-notice-item {
	display: block;
	font-size: 23rpx;
	color: #7c5a20;
	line-height: 1.65;
	margin-bottom: 6rpx;
}
.ps-notice-item:last-child {
	margin-bottom: 0;
}
.ps-em {
	font-weight: 700;
	color: #b45309;
}
.ps-fine {
	display: block;
	font-size: 20rpx;
	color: #9aa0a6;
	line-height: 1.5;
	text-align: center;
	padding: 4rpx 12rpx 0;
}
.ps-crop-wrap {
	display: flex;
	flex-direction: column;
	align-items: center;
}
.ps-crop-stage {
	position: relative;
	overflow: hidden;
	border-radius: 12rpx;
	background: #000;
}
.ps-crop-img {
	position: absolute;
	left: 0;
	top: 0;
}
.ps-mask {
	position: absolute;
	background: rgba(0, 0, 0, 0.55);
	pointer-events: none;
}
.ps-rect {
	position: absolute;
	border: 3rpx solid #22c55e;
	box-sizing: border-box;
	pointer-events: none;
}
.ps-handle {
	position: absolute;
	width: 28rpx;
	height: 28rpx;
	background: #22c55e;
	border-radius: 50%;
}
.h-tl { left: -14rpx; top: -14rpx; }
.h-tr { right: -14rpx; top: -14rpx; }
.h-bl { left: -14rpx; bottom: -14rpx; }
.h-br { right: -14rpx; bottom: -14rpx; }
.ps-crop-tip {
	font-size: 24rpx;
	color: #888;
	margin: 18rpx 0 6rpx;
	text-align: center;
	line-height: 1.5;
}
.ps-row {
	display: flex;
	width: 100%;
	margin-top: 20rpx;
}
.ps-row-fixed {
	padding-top: 16rpx;
}
.ps-btn {
	flex: 1;
	margin: 0 8rpx;
	height: 84rpx;
	line-height: 84rpx;
	font-size: 30rpx;
	border-radius: 16rpx;
	background: #fff;
	color: #333;
	border: 1rpx solid #e2e4ea;
}
.ps-btn.primary {
	background: #22c55e;
	color: #fff;
	border: none;
}
.ps-btn[disabled] {
	opacity: 0.5;
}
.ps-result {
	display: flex;
	flex-direction: column;
}
.ps-scroll {
	flex: 1;
	max-height: 72vh;
}
.ps-card {
	background: #fff;
	border-radius: 20rpx;
	padding: 24rpx;
	margin-bottom: 20rpx;
}
.ps-sec {
	display: block;
	font-size: 26rpx;
	font-weight: 600;
	color: #444;
	margin-bottom: 14rpx;
	margin-top: 6rpx;
}
.ps-cand {
	display: flex;
	flex-direction: row;
	align-items: center;
	padding: 18rpx 16rpx;
	border-radius: 14rpx;
	border: 2rpx solid #eef0f4;
	margin-bottom: 12rpx;
}
.ps-cand.active {
	border-color: #22c55e;
	background: #f3fdf6;
}
.ps-cand-main {
	flex: 1;
	display: flex;
	flex-direction: column;
}
.ps-cand-cn {
	font-size: 30rpx;
	font-weight: 600;
	color: #222;
}
.ps-cand-en {
	font-size: 22rpx;
	color: #999;
	margin-top: 4rpx;
}
.ps-cand-score {
	font-size: 24rpx;
	color: #b08900;
	margin-left: 10rpx;
}
.ps-cand-score.good {
	color: #16a34a;
}
.ps-cand-check {
	font-size: 30rpx;
	color: #22c55e;
	margin-left: 10rpx;
}
.ps-warn {
	font-size: 24rpx;
	color: #c2410c;
	line-height: 1.6;
	display: block;
	margin: 6rpx 0 14rpx;
}
.ps-manual {
	margin-top: 10rpx;
}
.ps-input {
	height: 76rpx;
	border: 2rpx solid #e5e7eb;
	border-radius: 14rpx;
	padding: 0 20rpx;
	font-size: 28rpx;
	background: #fafafa;
}
.ps-manual-list {
	margin-top: 10rpx;
	border: 1rpx solid #eee;
	border-radius: 14rpx;
	overflow: hidden;
}
.ps-manual-item {
	display: flex;
	flex-direction: row;
	align-items: baseline;
	padding: 16rpx 18rpx;
	border-bottom: 1rpx solid #f2f2f2;
}
.ps-manual-item:last-child {
	border-bottom: none;
}
.ps-manual-item .ps-cand-en {
	margin-left: 14rpx;
}
.ps-seg {
	display: flex;
	flex-direction: row;
	margin-bottom: 10rpx;
}
.ps-seg-item {
	flex: 1;
	height: 76rpx;
	line-height: 76rpx;
	text-align: center;
	font-size: 28rpx;
	color: #555;
	background: #f4f5f7;
	border-radius: 14rpx;
	margin: 0 6rpx;
}
.ps-seg-item.active {
	/* 选中态用浅底深色，实心主色只留给底部的「识别」 */
	background: #eafaf0;
	color: #15803d;
	font-weight: 600;
}
.ps-hint {
	display: block;
	font-size: 22rpx;
	color: #999;
	margin-bottom: 16rpx;
}
.ps-boxes {
	display: flex;
	flex-direction: row;
	flex-wrap: wrap;
}
.ps-box {
	display: flex;
	flex-direction: column;
	padding: 14rpx 18rpx;
	border-radius: 14rpx;
	border: 2rpx solid #e8eaee;
	margin: 0 12rpx 12rpx 0;
}
.ps-box.active {
	border-color: #22c55e;
	background: #f3fdf6;
}
.ps-box-id {
	font-size: 28rpx;
	color: #222;
	font-weight: 600;
}
.ps-box-type {
	font-size: 22rpx;
	color: #999;
	margin-top: 4rpx;
}
.ps-preview {
	padding: 8rpx 8rpx 0;
}
.ps-preview-text {
	font-size: 26rpx;
	color: #16a34a;
	font-weight: 600;
}

.ps-mode-bar {
	display: flex;
	flex-direction: row;
	width: 100%;
	margin-bottom: 14rpx;
	background: #eceef2;
	border-radius: 16rpx;
	padding: 6rpx;
	box-sizing: border-box;
}
.ps-mode-item {
	flex: 1;
	height: 64rpx;
	line-height: 64rpx;
	text-align: center;
	font-size: 26rpx;
	color: #555;
	border-radius: 12rpx;
}
.ps-mode-item.active {
	background: #fff;
	color: #111;
	font-weight: 600;
}
.ps-auto-bar {
	display: flex;
	flex-direction: row;
	align-items: center;
	width: 100%;
	margin-bottom: 12rpx;
}
.ps-auto-btn {
	height: 64rpx;
	line-height: 64rpx;
	padding: 0 28rpx;
	border-radius: 999rpx;
	/* 次要操作：浅底深字，绿色的实心主按钮只留给底部「识别」 */
	background: #eafaf0;
	color: #15803d;
	font-size: 26rpx;
	font-weight: 600;
	flex-shrink: 0;
}
.ps-auto-btn.disabled {
	opacity: 0.5;
}
.ps-auto-hint {
	flex: 1;
	margin-left: 16rpx;
	font-size: 22rpx;
	color: #888;
	line-height: 1.4;
}
.ps-grid-bar {
	display: flex;
	flex-direction: row;
	align-items: center;
	width: 100%;
	margin-bottom: 12rpx;
}
.ps-step {
	display: flex;
	flex-direction: row;
	align-items: center;
	margin-right: 18rpx;
}
.ps-step-label {
	font-size: 24rpx;
	color: #666;
	margin-right: 8rpx;
}
.ps-step-btn {
	width: 52rpx;
	height: 52rpx;
	line-height: 50rpx;
	text-align: center;
	border-radius: 12rpx;
	background: #fff;
	border: 1rpx solid #dfe2e8;
	font-size: 30rpx;
	color: #333;
}
.ps-step-val {
	min-width: 44rpx;
	text-align: center;
	font-size: 28rpx;
	color: #222;
	font-weight: 600;
}
.ps-mini-btn {
	margin-left: auto;
	height: 56rpx;
	line-height: 56rpx;
	padding: 0 20rpx;
	border-radius: 14rpx;
	font-size: 24rpx;
	background: #fff;
	color: #333;
	border: 1rpx solid #dfe2e8;
}
.ps-mini-btn.primary {
	/* 网格模式里的次要操作，同样别抢主按钮的绿色实心 */
	background: #eafaf0;
	color: #15803d;
	border-color: transparent;
}
.ps-rect {
	position: absolute;
	border: 3rpx solid rgba(148, 163, 184, 0.95);
	box-sizing: border-box;
	pointer-events: none;
	border-radius: 4rpx;
}
.ps-rect.active {
	border-color: #22c55e;
}
.ps-rect-tag {
	position: absolute;
	left: 4rpx;
	top: 4rpx;
	min-width: 28rpx;
	height: 28rpx;
	line-height: 28rpx;
	padding: 0 6rpx;
	text-align: center;
	font-size: 20rpx;
	color: #fff;
	background: rgba(15, 23, 42, 0.72);
	border-radius: 8rpx;
	box-sizing: border-box;
}
.ps-rect.active .ps-rect-tag {
	background: #22c55e;
}
.ps-rect-del {
	position: absolute;
	right: -18rpx;
	top: -18rpx;
	width: 40rpx;
	height: 40rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 50%;
	background: #ef4444;
	color: #fff;
	font-size: 22rpx;
	pointer-events: auto;
}
.ps-tools {
	display: flex;
	flex-direction: row;
	align-items: center;
	margin-top: 8rpx;
	width: 100%;
}
.ps-tool {
	padding: 8rpx 18rpx;
	margin-right: 12rpx;
	border-radius: 999rpx;
	background: #fff;
	border: 1rpx solid #dfe2e8;
	font-size: 24rpx;
	color: #333;
}
.ps-tool.disabled {
	opacity: 0.4;
}
.ps-tool-count {
	margin-left: auto;
	font-size: 22rpx;
	color: #888;
}
.ps-weak-tip {
	display: flex;
	align-items: flex-start;
	font-size: 22rpx;
	color: #b45309;
	background: #fffbeb;
	border: 1rpx solid #fde68a;
	border-radius: 12rpx;
	padding: 12rpx 16rpx;
	line-height: 1.55;
	margin-bottom: 14rpx;
}
.ps-result-head {
	display: flex;
	flex-direction: row;
	align-items: center;
	justify-content: space-between;
	margin-bottom: 12rpx;
	padding: 0 4rpx;
}
.ps-sec-inline {
	margin: 0;
	display: inline;
}
.ps-link {
	font-size: 24rpx;
	color: #16a34a;
	padding: 4rpx 8rpx;
}
.ps-item {
	background: #fff;
	border-radius: 20rpx;
	margin-bottom: 16rpx;
	border: 2rpx solid #eef0f4;
	overflow: hidden;
}
.ps-item.checked {
	border-color: rgba(34, 197, 94, 0.45);
}
.ps-item.open {
	border-color: #22c55e;
}
.ps-item-head {
	display: flex;
	flex-direction: row;
	align-items: center;
	padding: 20rpx 20rpx;
}
.ps-item-head .ps-check {
	width: 44rpx;
	height: 44rpx;
	line-height: 40rpx;
	box-sizing: border-box;
}
.ps-check {
	width: 40rpx;
	height: 40rpx;
	line-height: 40rpx;
	text-align: center;
	border-radius: 10rpx;
	border: 2rpx solid #cbd5e1;
	font-size: 26rpx;
	color: #fff;
	margin-right: 16rpx;
	flex-shrink: 0;

	display: flex;

	align-items: center;

	justify-content: center;
}
.ps-check.on {
	background: #22c55e;
	border-color: #22c55e;
}
.ps-item-main {
	flex: 1;
	display: flex;
	flex-direction: column;
	min-width: 0;
}
.ps-item-title {
	font-size: 30rpx;
	font-weight: 600;
	color: #222;
}
.ps-item-sub {
	font-size: 22rpx;
	color: #888;
	margin-top: 4rpx;
}
.ps-item-sub.warn {
	color: #c2410c;
}
.ps-item-tag {
	font-size: 20rpx;
	padding: 4rpx 10rpx;
	border-radius: 999rpx;
	margin-left: 10rpx;
	flex-shrink: 0;
}
.ps-item-tag.good {
	color: #16a34a;
	background: #ecfdf3;
}
.ps-item-tag.weak {
	color: #b45309;
	background: #fff7e6;
}
.ps-item-edit {
	font-size: 24rpx;
	color: #16a34a;
	padding: 6rpx 4rpx 6rpx 16rpx;
	flex-shrink: 0;
}
.ps-item-body {
	padding: 4rpx 20rpx 20rpx;
	border-top: 1rpx solid #f1f5f9;
}
.ps-item-actions {
	display: flex;
	flex-direction: row;
	flex-wrap: wrap;
	justify-content: space-between;
	margin-top: 6rpx;
}
.ps-ready-line {
	display: block;
	font-size: 24rpx;
	color: #16a34a;
	font-weight: 600;
	padding: 8rpx 12rpx 0;
	line-height: 1.5;
}

.ps-weak-tip .ak-icon { margin-right: 8rpx; margin-top: 4rpx; }
</style>
