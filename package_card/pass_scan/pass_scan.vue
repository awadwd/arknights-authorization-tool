<template>
	<view class="ps-page">
		<!-- 说明 -->
		<view class="ps-head">
			<text class="ps-title">识卡点亮</text>
			<text class="ps-sub">选一张通行证正面照片，本地识别英文名与精一/精二，不上传图片；识别完先由你确认再点亮。</text>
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
			<text class="ps-tip">· 建议单张近拍，卡面竖着、尽量占满画面</text>
			<text class="ps-tip">· 英文名一行的字高要够（≥ 40 像素），太远会认不出</text>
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
					<text v-if="!it._skip" class="ps-cand-check">✓</text>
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

		<!-- ② 裁剪 -->
		<view v-else-if="step === 'crop'" class="ps-crop-wrap">
			<view
				class="ps-crop-stage"
				:style="{ width: dispW + 'px', height: dispH + 'px' }"
				@touchstart.stop="onTouchStart"
				@touchmove.stop.prevent="onTouchMove"
				@touchend.stop="onTouchEnd"
				@touchcancel.stop="onTouchEnd"
			>
				<image class="ps-crop-img" :src="imgPath" :style="{ width: dispW + 'px', height: dispH + 'px' }" mode="scaleToFill" />
				<!-- 四周压暗 -->
				<view class="ps-mask" :style="maskTop"></view>
				<view class="ps-mask" :style="maskBottom"></view>
				<view class="ps-mask" :style="maskLeft"></view>
				<view class="ps-mask" :style="maskRight"></view>
				<!-- 裁剪框 -->
				<view class="ps-rect" :style="rectStyle">
					<view class="ps-handle h-tl"></view>
					<view class="ps-handle h-tr"></view>
					<view class="ps-handle h-bl"></view>
					<view class="ps-handle h-br"></view>
				</view>
			</view>
			<text class="ps-crop-tip">拖动框内移动，拖四个角缩放；把整张卡面（含白色边条）框进来</text>
			<view class="ps-row">
				<button class="ps-btn" @click="choosePhoto">重选</button>
				<button class="ps-btn primary" :disabled="busy" @click="runRecognize">{{ busy ? '识别中…' : '识别这张卡' }}</button>
			</view>
		</view>

		<!-- ③ 结果确认 -->
		<view v-else class="ps-result">
			<scroll-view class="ps-scroll" scroll-y>
				<view class="ps-card">
					<text class="ps-sec">识别到的干员（点一下改选）</text>
					<view
						v-for="(c, ci) in candRows"
						:key="ci"
						class="ps-cand"
						:class="{ active: chosenId === c.id }"
						@click="pickCandidate(c)"
					>
						<view class="ps-cand-main">
							<text class="ps-cand-cn">{{ c.cn }}</text>
							<text class="ps-cand-en">{{ c.en }}</text>
						</view>
						<text class="ps-cand-score" :class="{ good: c.score <= 0.3 }">{{ c.scoreText }}</text>
						<text v-if="chosenId === c.id" class="ps-cand-check">✓</text>
					</view>
					<text v-if="!candRows.length" class="ps-warn">没找到能对上的名字。可以靠近一点、换个角度重拍；或在下面手动输入中文名。</text>

					<view class="ps-manual">
						<input class="ps-input" v-model="manualQuery" placeholder="识别不准？输入干员中文名修正" @input="onManualInput" />
						<view v-if="manualHits.length" class="ps-manual-list">
							<view v-for="(m, mi) in manualHits" :key="mi" class="ps-manual-item" @click="chooseManual(m)">
								<text class="ps-cand-cn">{{ m.cn }}</text>
								<text class="ps-cand-en">{{ m.en }}</text>
							</view>
						</view>
					</view>
				</view>

				<view v-if="chosenChar" class="ps-card">
					<text class="ps-sec">款式（精一 / 精二）</text>
					<view class="ps-seg">
						<view class="ps-seg-item" :class="{ active: chosenElite === 1 }" @click="chosenElite = 1">精一 · 纯色</view>
						<view class="ps-seg-item" :class="{ active: chosenElite === 2 }" @click="chosenElite = 2">精二 · 彩窗</view>
					</view>
					<text class="ps-hint">颜色初判：{{ eliteGuessText }}（不确定就按实际卡面选）</text>

					<text class="ps-sec">所属盒号（同名干员可能在多个盒里）</text>
					<text v-if="boxesLoading" class="ps-hint">正在加载盒号数据…</text>
					<text v-else-if="!charBoxes.length" class="ps-warn">没查到这位干员的盒号，请检查网络后重试，或返回换一位干员。</text>
					<view class="ps-boxes">
						<view
							v-for="(b, bi) in charBoxes"
							:key="bi"
							class="ps-box"
							:class="{ active: chosenBoxId === b.Box_id }"
							@click="chosenBoxId = b.Box_id"
						>
							<text class="ps-box-id">盒号 {{ b.Box_id }}</text>
							<text class="ps-box-type">{{ b.typeText }}</text>
						</view>
					</view>
				</view>

				<view v-if="chosenChar" class="ps-preview">
					<text class="ps-preview-text">将点亮：{{ chosenChar.cn }} · {{ chosenElite === 1 ? '精一' : '精二' }} · 盒号 {{ chosenBoxId || '—' }}</text>
				</view>
				<!-- #ifndef MP-WEIXIN -->
				<view v-if="chosenChar && chosenBoxId" class="ps-card">
					<text class="ps-sec">导出结果文件（JSON，供其他端导入）</text>
					<text class="ps-code" selectable>{{ exportJson }}</text>
					<button class="ps-btn ps-copy-btn" @click="saveExportJson">保存为 JSON 文件</button>
				</view>
				<!-- #endif -->
			</scroll-view>

			<text class="ps-fine">单机 OCR 识别 · 未接入任何大模型 · 图片不上传 · 结果仅供参考，请在点亮前核对并可手动修正</text>
			<view class="ps-row ps-row-fixed">
				<button class="ps-btn" @click="resetAll">换一张</button>
				<button class="ps-btn primary" :disabled="!chosenChar || !chosenBoxId || busy" @click="applyLight">确认点亮</button>
			</view>
		</view>
	</view>
</template>

<script>
import {
	recognizePass,
	estimateElite
} from './vision.js';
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
			rect: { x: 0, y: 0, w: 0, h: 0 },
			drag: { mode: '', sx: 0, sy: 0, rect: null },
			busy: false,

			candRows: [],
			eliteGuess: 1,
			eliteGuessOk: false,
			chosenId: '',
			chosenChar: null, // { cn, en }
			chosenElite: 1,
			chosenBoxId: '',
			charBoxes: [],
			boxesLoading: false,
			manualQuery: '',
			manualHits: [],
			allChars: [],
			enToCn: {},
			importFileName: '',
			importError: '',
			importItems: [],
			importMissing: 0
		};
	},
	computed: {
		rectStyle() {
			const r = this.rect;
			return {
				left: r.x + 'px',
				top: r.y + 'px',
				width: r.w + 'px',
				height: r.h + 'px'
			};
		},
		maskTop() {
			const r = this.rect;
			return { left: '0px', top: '0px', width: '100%', height: Math.max(0, r.y) + 'px' };
		},
		maskBottom() {
			const r = this.rect;
			return {
				left: '0px',
				top: r.y + r.h + 'px',
				width: '100%',
				height: Math.max(0, this.dispH - (r.y + r.h)) + 'px'
			};
		},
		maskLeft() {
			const r = this.rect;
			return { left: '0px', top: r.y + 'px', width: Math.max(0, r.x) + 'px', height: r.h + 'px' };
		},
		maskRight() {
			const r = this.rect;
			return {
				left: r.x + r.w + 'px',
				top: r.y + 'px',
				width: Math.max(0, this.dispW - (r.x + r.w)) + 'px',
				height: r.h + 'px'
			};
		},
		eliteGuessText() {
			return this.eliteGuess === 1 ? '偏精一（下半纯色）' : '偏精二（下半多色/彩窗）';
		},
		exportJson() {
			if (!this.chosenChar || !this.chosenBoxId) return '';
			return buildResultJson([
				{
					en: this.chosenChar.en || this.chosenChar.cn,
					cn: this.chosenChar.cn,
					boxId: this.chosenBoxId,
					elite: this.chosenElite
				}
			]);
		},
		exportFileName() {
			const en = String((this.chosenChar && (this.chosenChar.en || this.chosenChar.cn)) || 'item').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
			const box = String(this.chosenBoxId || '').replace(/[^A-Za-z0-9.]+/g, '');
			return 'akpass-' + (en || 'item') + '-' + box + '-e' + (this.chosenElite === 2 ? 2 : 1) + '.json';
		},
		importPickCount() {
			let n = 0;
			for (let i = 0; i < this.importItems.length; i++) if (!this.importItems[i]._skip) n++;
			return n;
		}
	},
	onLoad() {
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
					// 默认裁剪框：居中、按通行证卡面长宽比（约 0.36）取最大
					let h = Math.round(dh * 0.88);
					let w = Math.round(h * 0.38);
					if (w > dw * 0.94) {
						w = Math.round(dw * 0.94);
						h = Math.round(w / 0.38);
					}
					if (h > dh * 0.96) h = Math.round(dh * 0.96);
					const x = Math.max(0, Math.round((dw - w) / 2));
					const y = Math.max(0, Math.round((dh - h) / 2));
					this.imgPath = info.path || path;
					this.natW = nw;
					this.natH = nh;
					this.dispW = dw;
					this.dispH = dh;
					this.rect = { x, y, w, h };
					this.step = 'crop';
					this.busy = false;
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

		// ---------------- 裁剪框手势 ----------------
		onTouchStart(e) {
			this.measureStage();
			const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
			if (!t) return;
			const x = t.clientX - this.stageLeft;
			const y = t.clientY - this.stageTop;
			const r = this.rect;
			const near = 34;
			let mode = '';
			if (Math.abs(x - r.x) <= near && Math.abs(y - r.y) <= near) mode = 'tl';
			else if (Math.abs(x - (r.x + r.w)) <= near && Math.abs(y - r.y) <= near) mode = 'tr';
			else if (Math.abs(x - r.x) <= near && Math.abs(y - (r.y + r.h)) <= near) mode = 'bl';
			else if (Math.abs(x - (r.x + r.w)) <= near && Math.abs(y - (r.y + r.h)) <= near) mode = 'br';
			else if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) mode = 'move';
			this.drag = { mode, sx: x, sy: y, rect: { x: r.x, y: r.y, w: r.w, h: r.h } };
		},
		onTouchMove(e) {
			const m = this.drag.mode;
			if (!m) return;
			const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
			if (!t) return;
			const x = t.clientX - this.stageLeft;
			const y = t.clientY - this.stageTop;
			const dx = x - this.drag.sx;
			const dy = y - this.drag.sy;
			const b = this.drag.rect;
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
			this.rect = r;
		},
		onTouchEnd() {
			this.drag = { mode: '', sx: 0, sy: 0, rect: null };
		},

		// ---------------- 读像素 + 识别 ----------------
		async readCropPixels() {
			const r = this.rect;
			const kx = this.natW / this.dispW;
			const ky = this.natH / this.dispH;
			const sx = Math.max(0, Math.round(r.x * kx));
			const sy = Math.max(0, Math.round(r.y * ky));
			const sw = Math.max(8, Math.min(this.natW - sx, Math.round(r.w * kx)));
			const sh = Math.max(8, Math.min(this.natH - sy, Math.round(r.h * ky)));
			// 输出尺寸：长边不超过 1400，够名字行 ≥ 40px 又不会让 getImageData 太大
			const MAXSIDE = 1400;
			const sc = Math.min(1, MAXSIDE / Math.max(sw, sh));
			const outW = Math.max(16, Math.round(sw * sc));
			const outH = Math.max(16, Math.round(sh * sc));

			let data = null;
			// #ifdef MP-WEIXIN
			const canvas = wx.createOffscreenCanvas({ type: '2d', width: outW, height: outH });
			const ctx = canvas.getContext('2d');
			const img = canvas.createImage();
			await new Promise((resolve, reject) => {
				img.onload = resolve;
				img.onerror = reject;
				img.src = this.imgPath;
			});
			ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);
			data = ctx.getImageData(0, 0, outW, outH).data;
			// #endif
			// #ifndef MP-WEIXIN
			const img2 = new Image();
			img2.src = this.imgPath;
			await new Promise((resolve, reject) => {
				if (img2.complete) return resolve();
				img2.onload = resolve;
				img2.onerror = reject;
			});
			const cvs = document.createElement('canvas');
			cvs.width = outW;
			cvs.height = outH;
			const ctx2 = cvs.getContext('2d');
			ctx2.drawImage(img2, sx, sy, sw, sh, 0, 0, outW, outH);
			data = ctx2.getImageData(0, 0, outW, outH).data;
			// #endif
			return { px: data, w: outW, h: outH };
		},
		async runRecognize() {
			if (this.busy) return;
			this.busy = true;
			try {
				const { px, w, h } = await this.readCropPixels();
				// 左边白条位置随裁剪松紧变化：多试几档让开比例，取分数最好的那次
				const area = { x: 0, y: 0, w, h };
				const percs = [];
				const skips = [0.1, 0.2, 0.3];
				for (let i = 0; i < skips.length; i++) {
					try {
						percs.push(recognizePass(px, w, h, area, { stripSkip: skips[i], topK: 6 }));
					} catch (e) {}
				}
				percs.sort((a, b) => a.score - b.score);
				const best = percs[0] || { ok: false, score: 1, candidates: [] };
				const rows = [];
				const seen = {};
				for (let i = 0; i < best.candidates.length; i++) {
					const c = best.candidates[i];
					const ms = c.matches || [];
					for (let j = 0; j < ms.length; j++) {
						const m = ms[j];
						if (!m || !m.cn || seen[m.cn]) continue;
						seen[m.cn] = 1;
						rows.push({
							id: c.key + '|' + m.en,
							cn: m.cn,
							en: m.en,
							score: c.score,
							scoreText: Math.round(Math.max(0, 1 - c.score) * 100) + '%'
						});
					}
					if (rows.length >= 8) break;
				}
				const el = estimateElite(px, w, h, area);
				this.eliteGuess = el && el.elite === 2 ? 2 : 1;
				this.eliteGuessOk = true;
				this.candRows = rows;
				this.chosenId = '';
				this.chosenChar = null;
				this.chosenElite = this.eliteGuess;
				this.chosenBoxId = '';
				this.charBoxes = [];
				this.manualQuery = '';
				this.manualHits = [];
				if (rows.length) this.pickCandidate(rows[0]);
				this.step = 'result';
			} catch (e) {
				console.error('recognize failed', e);
				uni.showToast({ title: '识别出错，请重试或换一张', icon: 'none' });
			}
			this.busy = false;
		},

		// ---------------- 确认结果 ----------------
		async pickCandidate(c) {
			this.chosenId = c.id;
			this.chosenChar = { cn: c.cn, en: c.en };
			this.manualHits = [];
			await this.loadBoxesFor(c.cn);
		},
		chooseManual(m) {
			this.chosenId = 'manual|' + m.cn;
			this.chosenChar = { cn: m.cn, en: m.en };
			this.manualHits = [];
			this.manualQuery = '';
			this.loadBoxesFor(m.cn);
		},
		onManualInput(e) {
			const q = String((e && e.detail && e.detail.value) || this.manualQuery || '').trim();
			this.manualQuery = q;
			if (!q) {
				this.manualHits = [];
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
			this.manualHits = hits;
		},
		async loadBoxesFor(cn) {
			const seq = (this._boxesSeq = (this._boxesSeq || 0) + 1);
			this.charBoxes = [];
			this.chosenBoxId = '';
			this.boxesLoading = true;
			try {
				let arr = null;
				const res = await loadBoxes();
				arr = (res && res.data) || null;
				if (seq !== this._boxesSeq) return; // 已经切到别的候选，丢弃过期结果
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
				this.charBoxes = list;
				this.chosenBoxId = list.length ? list[0].Box_id : '';
			} catch (e) {
				if (seq !== this._boxesSeq) return;
				this.charBoxes = [];
				this.chosenBoxId = '';
			} finally {
				if (seq === this._boxesSeq) this.boxesLoading = false;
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
		applyLight() {
			if (!this.chosenChar || !this.chosenBoxId) return;
			try {
				const name = this.chosenChar.cn;
				const boxId = this.chosenBoxId;
				const level = this.chosenElite === 1 ? 'elite1' : 'elite2';
				let owned = uni.getStorageSync('ownedCharacters') || {};
				if (!owned || typeof owned !== 'object' || Array.isArray(owned)) owned = {};
				const prev = owned[name] && typeof owned[name] === 'object' ? owned[name] : {};
				const boxPrev = prev[boxId] && typeof prev[boxId] === 'object' ? prev[boxId] : {};
				const levelPrev = boxPrev[level] && typeof boxPrev[level] === 'object' ? boxPrev[level] : {};
				const count = typeof levelPrev.count === 'number' && levelPrev.count > 0 ? levelPrev.count : 1;
				const nextBox = {
					elite1: { owned: false, count: 0, paired: false },
					elite2: { owned: false, count: 0, paired: false },
					pair: { owned: false, count: 0 },
					...boxPrev,
					[level]: { owned: true, count, paired: !!levelPrev.paired },
					lastUpdated: Date.now()
				};
				const next = { ...owned, [name]: { ...prev, [boxId]: nextBox } };
				uni.setStorageSync('ownedCharacters', next);
				uni.setStorageSync('passScanAppliedAt', Date.now());
				// 已登录账号则顺手把展柜推上云端（未登录安静跳过，展柜页 onShow 也会补一次）
				this.uploadShowcaseToCloud().catch(() => {});
				uni.showToast({ title: '已点亮 ' + name + (this.chosenElite === 1 ? ' 精一' : ' 精二'), icon: 'success', duration: 1600 });
				setTimeout(() => {
					uni.navigateBack({ delta: 1 });
				}, 800);
			} catch (e) {
				console.error('applyLight failed', e);
				uni.showToast({ title: '写入展柜失败', icon: 'none' });
			}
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
			this.candRows = [];
			this.chosenId = '';
			this.chosenChar = null;
			this.chosenBoxId = '';
			this.charBoxes = [];
			this.manualQuery = '';
			this.manualHits = [];
			this.busy = false;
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
	background: #22c55e;
	color: #fff;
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
</style>
