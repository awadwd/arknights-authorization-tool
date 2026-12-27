<template>
	<view class="ps" :class="dark ? 'ps-dark' : 'ps-light'">

		<!-- ===================== 头部 ===================== -->
		<!-- #ifdef MP-WEIXIN -->
		<view class="ps-head">
			<text class="ps-kicker">SETTINGS SYNC</text>
			<text class="ps-title">设置云同步</text>
			<text class="ps-desc">
				微信登录后，把主题、布局、头像规则、收藏这些本机偏好保存到自己的云端空间；换手机或重装后用同一个微信登录即可恢复。
				仅自己可见，不支持转赠或分享；仅包含个性化设置，不含盒号、搜索词等业务数据。
			</text>
		</view>
		<!-- #endif -->
		<!-- #ifndef MP-WEIXIN -->
		<view class="ps-head">
			<text class="ps-kicker">SETTINGS BACKUP</text>
			<text class="ps-title">设置备份与迁移</text>
			<text class="ps-desc">
				把主题、布局、头像规则、收藏这些本机偏好打包成备份码，换手机或重装时还原，不用重新点一遍。
				仅包含个性化设置，不含盒号、搜索词等业务数据。
			</text>
		</view>
		<!-- #endif -->

		<!-- ===================== 待应用（云端 / 配置文件 / 取回码） ===================== -->
		<view class="card" v-if="incoming">
			<view class="card-head">
				<text class="card-title">{{ sourceLabel }}</text>
				<text class="card-tag">{{ changeCount }} 项变化</text>
			</view>
			<view class="diff">
				<view class="diff-row" v-for="(d, i) in diffList" :key="i">
					<view class="diff-name">
						<text class="diff-label">{{ d.label }}</text>
						<text class="diff-group">{{ d.group }}</text>
					</view>
					<view class="diff-value">
						<text class="diff-before" v-if="!d.same">{{ d.currentText }}</text>
						<text class="diff-arrow" v-if="!d.same">→</text>
						<text class="diff-after" :class="{ muted: d.same }">{{ d.same ? d.incomingText + '（不变）' : d.incomingText }}</text>
					</view>
				</view>
			</view>
			<view class="btn-solid" :class="{ disabled: applying }" @click="applyIncoming">
				<text>{{ applying ? '正在写入…' : '应用这份设置' }}</text>
			</view>
			<view class="btn-ghost" @click="resetIncoming"><text>取消，回到我的设置</text></view>
		</view>

		<!-- #ifdef MP-WEIXIN -->
		<!-- ===================== 未登录 ===================== -->
		<view class="card" v-else-if="!mpAuth">
			<view class="card-head">
				<text class="card-title">微信登录</text>
			</view>
			<text class="card-desc">仅用于确认你的微信身份，用来保存和恢复自己的个性化设置；不会获取头像、昵称等资料。</text>
			<view class="btn-solid" :class="{ disabled: mpBusy }" @click="doMpLogin">
				<text>{{ mpBusy ? '登录中…' : '微信登录' }}</text>
			</view>
		</view>

		<!-- ===================== 已登录 ===================== -->
		<view class="card" v-else>
			<view class="card-head">
				<text class="card-title">已登录</text>
				<text class="card-tag">用户 {{ mpAuth.uid }}</text>
			</view>
			<text class="card-desc">{{ mpStatusText }}</text>
			<view class="btn-solid" :class="{ disabled: mpBusy }" @click="mpUpload">
				<text>{{ mpBusy ? '处理中…' : (mpHas ? '更新我的云端设置' : '上传我的设置到云端') }}</text>
			</view>
			<view class="btn-ghost" :class="{ disabled: mpBusy || !mpHas }" @click="mpRestore">
				<text>从云端恢复我的设置</text>
			</view>
			<view class="row-actions">
				<view class="btn-ghost small" :class="{ disabled: mpBusy }" @click="doMpLogout"><text>退出登录</text></view>
				<view class="btn-ghost small" :class="{ disabled: mpBusy || !mpHas }" @click="mpDeleteCloud"><text>删除云端存档</text></view>
			</view>
			<text class="card-note">云端只保存一份设置，再次上传会覆盖；只有你当前登录的微信能读取。</text>
		</view>

		<!-- ===================== 我当前的偏好 ===================== -->
		<view class="card" v-if="mpAuth && !incoming">
			<view class="card-head">
				<text class="card-title">我当前的偏好</text>
				<text class="card-tag">{{ ownList.length }} 项</text>
			</view>
			<view class="diff">
				<view class="diff-row" v-for="(d, i) in ownList" :key="i">
					<view class="diff-name">
						<text class="diff-label">{{ d.label }}</text>
						<text class="diff-group">{{ d.group }}</text>
					</view>
					<text class="diff-after">{{ d.text }}</text>
				</view>
			</view>
		</view>

		<!-- ===================== 导入配置文件 ===================== -->
		<view class="card">
			<view class="card-head">
				<text class="card-title">导入配置文件</text>
			</view>
			<text class="card-desc">在 App 或电脑端「设置 → 备份与迁移 → 导出配置文件」后，把文件发到微信；点下面按钮，从聊天记录里选中该文件即可导入。</text>
			<view class="btn-solid" :class="{ disabled: mpImporting }" @click="importConfigFile">
				<text>{{ mpImporting ? '读取中…' : '从微信聊天选择配置文件' }}</text>
			</view>
			<text class="card-note">导入只读取个性化偏好并覆盖同名项，不含盒号、搜索词等数据；小程序端不提供导出。</text>
		</view>

		<text class="ps-foot">设置只保存在你自己的微信账号下，其他微信用户看不到。</text>
		<!-- #endif -->

		<!-- #ifndef MP-WEIXIN -->
		<!-- ===================== 我的备份 ===================== -->
		<view class="card" v-else>
			<view class="card-head">
				<text class="card-title">我当前的偏好</text>
				<text class="card-tag">{{ ownList.length }} 项</text>
			</view>
			<view class="diff">
				<view class="diff-row" v-for="(d, i) in ownList" :key="i">
					<view class="diff-name">
						<text class="diff-label">{{ d.label }}</text>
						<text class="diff-group">{{ d.group }}</text>
					</view>
					<text class="diff-after">{{ d.text }}</text>
				</view>
			</view>

			<view class="btn-solid" @click="generateToken">
				<text>{{ token ? '重新生成备份码' : '生成备份码' }}</text>
			</view>

			<view class="token-box" v-if="token">
				<text class="token-text" selectable>{{ token }}</text>
				<view class="token-meta">
					<text class="token-len">{{ token.length }} 字符</text>
					<text class="token-copy" @click="copyToken">复制</text>
				</view>
			</view>

			<view class="row-actions" v-if="token">
				<view class="btn-ghost small" :class="{ disabled: uploading }" @click="uploadCode">
					<text>{{ uploading ? '生成中…' : (code ? '重新生成取回码' : '生成取回码') }}</text>
				</view>
			</view>

			<view class="code-box" v-if="code">
				<text class="code-label">取回码（30 天有效）</text>
				<text class="code-value" selectable>{{ code }}</text>
				<view class="code-foot">
					<text class="code-del">作废码 {{ delCode }}</text>
					<text class="token-copy" @click="copyCode">复制</text>
				</view>
				<text class="code-hint">换手机或重装后，在新设备上输入取回码即可取回自己的设置；作废码用于提前让取回码失效，请与取回码分开保存。</text>
			</view>
		</view>

		<!-- ===================== 恢复 ===================== -->
		<view class="card">
			<view class="card-head">
				<text class="card-title">还原我的设置</text>
			</view>
			<text class="card-desc">粘贴之前保存的备份码或取回码，读回自己的设置。</text>
			<textarea
				class="input"
				v-model="input"
				placeholder="AKP1… 或 K7M2QX"
				placeholder-class="input-ph"
				:maxlength="-1"
				auto-height
			/>
			<view class="btn-solid" :class="{ disabled: loading }" @click="restore">
				<text>{{ loading ? '读取中…' : '读取并预览' }}</text>
			</view>
			<text class="card-note">
				应用后会覆盖你当前同名的偏好项，收藏与头像名单也会一并替换。数据缓存不受影响。
			</text>
		</view>

		<view class="card">
			<view class="card-head">
				<text class="card-title">我的云存档</text>
				<text class="card-tag" v-if="archiveCode">{{ archiveCode }}</text>
			</view>
			<text class="card-desc">换设备、重装系统时，用存档码把自己的设置取回来。存档不会过期；设置了 PIN 后，仅凭存档码无法修改存档。</text>
			<input
				class="input input-line"
				v-model="archiveCode"
				placeholder="存档码，留空则自动生成（如 K7M2-QX9P）"
				placeholder-class="input-ph"
				:maxlength="12"
			/>
			<input
				class="input input-line"
				v-model="archivePin"
				placeholder="PIN，4~8 位数字，可留空"
				placeholder-class="input-ph"
				:maxlength="8"
				type="number"
			/>
			<view class="row-actions">
				<view class="btn-solid" :class="{ disabled: archiveBusy }" @click="saveArchive">
					<text>{{ archiveBusy ? '处理中…' : '上传当前设置' }}</text>
				</view>
			</view>
			<view class="btn-ghost" @click="loadArchive"><text>从存档恢复</text></view>
			<text class="card-note">
				存档只含偏好设置和成绩摘要，不含缓存数据。上传会覆盖同码存档，设置了 PIN 请妥善保管。
			</text>
		</view>

		<!-- ===================== 导出配置文件（App / 桌面端） ===================== -->
		<view class="card">
			<view class="card-head">
				<text class="card-title">导出配置文件</text>
			</view>
			<text class="card-desc">把本机个性化设置导出成一个 .json 文件。发到微信后，可在小程序端「设置云同步 → 导入配置文件」里选中它导入，App 与小程序之间无缝切换。</text>
			<view class="btn-solid" @click="exportConfigFile">
				<text>导出为配置文件</text>
			</view>
			<text class="card-note">配置文件只含个性化偏好，不含盒号、搜索词等数据；小程序端不提供导出。</text>
		</view>

		<text class="ps-foot">备份码由本机生成，不经过服务器；取回码会暂存在云端，30 天后自动删除。</text>
		<!-- #endif -->
	</view>
</template>

<script>
	import {
		PREF_FIELDS,
		collectPrefs,
		applyPrefs,
		diffPrefs,
		encodePrefs,
		decodePrefs,
		parsePrefsFile,
		exportPrefsFile,
		sharePrefsFile,
		choosePrefsFile,
		readMpAuth,
		clearMpAuth,
		mpLogin,
		mpPull,
		mpPush,
		mpDelete,
		mpLogout
	} from '@/utils/profileShare.js';
	// #ifndef MP-WEIXIN
	import {
		uploadProfile,
		fetchProfile,
		isShortCode,
		extractToken,
		extractShortCode
	} from '@/utils/profileShare.js';
	import { copyText } from '@/utils/openLink.js';
	import { archiveSave, archiveLoad } from '@/utils/cloudSync.js';
	// #endif
	import { invalidate } from '@/utils/avatarPref.js';
	import errorLog from '@/utils/errorLog.js';

	const CODE_CACHE = 'profileShareLast';

	export default {
		data() {
			return {
				dark: false,
				ownList: [],
				token: '',
				code: '',
				delCode: '',
				input: '',
				loading: false,
				uploading: false,
				applying: false,
				incoming: null,
				diffList: [],
				changeCount: 0,
				sourceLabel: '从备份内容读取',
				archiveCode: '',
				archivePin: '',
				archiveBusy: false,
				// 小程序端：微信登录云同步
				mpAuth: null,
				mpBusy: false,
				mpHas: false,
				mpAt: 0,
				mpImporting: false
			};
		},

		computed: {
			mpStatusText() {
				if (this.mpHas) {
					return '云端已有一份设置' + (this.mpAt ? '（' + this.formatMpTime(this.mpAt) + ' 保存）' : '') + '，可随时恢复到本机。';
				}
				return '云端还没有保存设置，点下面按钮把当前偏好上传上去。';
			}
		},

		onLoad(query) {
			this.loadTheme();
			this.loadOwn();

			// #ifdef MP-WEIXIN
			try { uni.setNavigationBarTitle({ title: '设置云同步' }); } catch (e) { /* 忽略 */ }
			// 本页不需要转发菜单
			try { uni.hideShareMenu({ menus: ['shareAppMessage', 'shareTimeline'] }); } catch (e) { /* 低版本忽略 */ }
			this.mpAuth = readMpAuth();
			if (this.mpAuth && this.mpAuth.token) this.syncMpStatus();
			return;
			// #endif

			// #ifndef MP-WEIXIN
			// 本页只用于本机设置备份与还原，不需要转发菜单
			try { uni.hideShareMenu({ menus: ['shareAppMessage', 'shareTimeline'] }); } catch (e) { /* 低版本忽略 */ }
			try {
				this.archiveCode = uni.getStorageSync('archiveCode') || '';
			} catch (e) { /* 读不到就算了 */ }

			const q = query || {};
			if (q.c) {
				this.input = String(q.c);
				this.sourceLabel = '取回码 ' + String(q.c).toUpperCase();
				this.loading = true;
				this.readShortCode(String(q.c));
				return;
			}
			if (q.p) {
				this.input = String(q.p);
				this.sourceLabel = '来自链接';
				this.previewToken(String(q.p));
			}
			// #endif
		},

		methods: {
			loadTheme() {
				try {
					const t = uni.getStorageSync('themeMode');
					this.dark = ['ark', 'ak', 'liquidDark'].indexOf(t) > -1;
				} catch (e) {
					this.dark = false;
				}
			},

			loadOwn() {
				try {
					const cur = collectPrefs();
					this.ownList = PREF_FIELDS.filter((f) => cur[f.key] !== undefined).map((f) => ({
						group: f.group,
						label: f.label,
						text: f.fmt(cur[f.key])
					}));
				} catch (e) {
					errorLog.logError(e, 'profile_share.loadOwn');
					this.ownList = [];
				}
			},

			formatMpTime(ts) {
				const n = Number(ts) || 0;
				if (!n) return '';
				const d = new Date(n);
				if (isNaN(d.getTime())) return '';
				const p = (x) => (x < 10 ? '0' + x : '' + x);
				return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
			},

			/* ---------------- 小程序端：微信登录 · 云同步 ---------------- */
			handleMpExpired(msg) {
				clearMpAuth();
				this.mpAuth = null;
				this.mpHas = false;
				this.mpAt = 0;
				uni.showToast({ title: msg || '登录已过期，请重新登录', icon: 'none' });
			},

			async syncMpStatus() {
				const auth = this.mpAuth;
				if (!auth || !auth.token) return;
				try {
					const r = await mpPull(auth);
					if (!this.mpAuth || this.mpAuth.token !== auth.token) return;
					if (r.unauthorized) {
						this.handleMpExpired(r.msg);
						return;
					}
					if (!r.ok) return;
					this.mpHas = !!r.has;
					this.mpAt = r.at || 0;
					if (r.uid && this.mpAuth.uid !== r.uid) {
						this.mpAuth = { ...this.mpAuth, uid: r.uid };
					}
				} catch (e) { /* 静默失败，等下次操作再试 */ }
			},

			doMpLogin() {
				if (this.mpBusy) return;
				this.mpBusy = true;
				uni.login({
					provider: 'weixin',
					success: async (res) => {
						const code = res && res.code;
						if (!code) {
							this.mpBusy = false;
							uni.showToast({ title: '没拿到微信登录凭证，请重试', icon: 'none' });
							return;
						}
						try {
							const r = await mpLogin(code);
							if (!r.ok) {
								uni.showToast({ title: r.msg || '登录失败，请重试', icon: 'none' });
								return;
							}
							this.mpAuth = r.auth;
							this.mpHas = false;
							this.mpAt = 0;
							uni.showToast({ title: '登录成功', icon: 'success' });
							await this.syncMpStatus();
						} catch (e) {
							errorLog.logError(e, 'profile_share.doMpLogin');
							uni.showToast({ title: '登录失败，请重试', icon: 'none' });
						} finally {
							this.mpBusy = false;
						}
					},
					fail: () => {
						this.mpBusy = false;
						uni.showToast({ title: '微信登录未完成', icon: 'none' });
					}
				});
			},

			mpUpload() {
				const auth = this.mpAuth;
				if (!auth || this.mpBusy) return;
				const doSave = async () => {
					this.mpBusy = true;
					try {
						const p = encodePrefs(collectPrefs());
						const r = await mpPush(auth, p);
						if (r.unauthorized) {
							this.handleMpExpired(r.msg);
							return;
						}
						if (!r.ok) {
							uni.showToast({ title: r.msg || '上传失败，请重试', icon: 'none' });
							return;
						}
						this.mpHas = true;
						this.mpAt = r.at || Date.now();
						uni.showToast({ title: '已保存到云端', icon: 'success' });
					} catch (e) {
						errorLog.logError(e, 'profile_share.mpUpload');
						uni.showToast({ title: '上传失败，请重试', icon: 'none' });
					} finally {
						this.mpBusy = false;
					}
				};
				if (this.mpHas) {
					uni.showModal({
						title: '覆盖云端设置？',
						content: '云端已经有一份设置，上传会用当前本机偏好覆盖它。',
						confirmText: '覆盖上传',
						cancelText: '取消',
						success: (m) => { if (m.confirm) doSave(); }
					});
					return;
				}
				doSave();
			},

			async mpRestore() {
				const auth = this.mpAuth;
				if (!auth || this.mpBusy) return;
				this.mpBusy = true;
				try {
					const r = await mpPull(auth);
					if (r.unauthorized) {
						this.handleMpExpired(r.msg);
						return;
					}
					if (!r.ok) {
						uni.showToast({ title: r.msg || '读取失败，请重试', icon: 'none' });
						return;
					}
					if (!r.has || !r.p) {
						this.mpHas = false;
						this.mpAt = 0;
						uni.showToast({ title: '云端还没有保存设置', icon: 'none' });
						return;
					}
					this.mpHas = true;
					this.mpAt = r.at || 0;
					this.previewToken(r.p, '云端存档');
				} catch (e) {
					errorLog.logError(e, 'profile_share.mpRestore');
					uni.showToast({ title: '读取失败，请重试', icon: 'none' });
				} finally {
					this.mpBusy = false;
				}
			},

			doMpLogout() {
				const auth = this.mpAuth;
				if (!auth || this.mpBusy) return;
				uni.showModal({
					title: '退出登录',
					content: '退出后不会删除云端的设置，下次用同一个微信登录还能恢复。',
					confirmText: '退出',
					cancelText: '取消',
					success: async (m) => {
						if (!m.confirm) return;
						this.mpBusy = true;
						try {
							await mpLogout(auth);
						} catch (e) { /* 网络失败也清本地 */ }
						clearMpAuth();
						this.mpAuth = null;
						this.mpHas = false;
						this.mpAt = 0;
						this.mpBusy = false;
						uni.showToast({ title: '已退出登录', icon: 'none' });
					}
				});
			},

			mpDeleteCloud() {
				const auth = this.mpAuth;
				if (!auth || this.mpBusy || !this.mpHas) return;
				uni.showModal({
					title: '删除云端存档',
					content: '会删除你保存在云端的这份个性化设置，本机设置不受影响。删除后换手机将无法恢复。',
					confirmText: '删除',
					cancelText: '取消',
					success: async (m) => {
						if (!m.confirm) return;
						this.mpBusy = true;
						try {
							const r = await mpDelete(auth);
							if (r.unauthorized) {
								this.handleMpExpired(r.msg);
								return;
							}
							if (!r.ok) {
								uni.showToast({ title: r.msg || '删除失败，请重试', icon: 'none' });
								return;
							}
							this.mpHas = false;
							this.mpAt = 0;
							uni.showToast({ title: '已删除云端存档', icon: 'success' });
						} catch (e) {
							uni.showToast({ title: '删除失败，请重试', icon: 'none' });
						} finally {
							this.mpBusy = false;
						}
					}
				});
			},

			/* ---------------- 配置文件导入 / 导出 ---------------- */
			async importConfigFile() {
				if (this.mpImporting) return;
				this.mpImporting = true;
				try {
					const f = await choosePrefsFile();
					if (!f || !f.ok) {
						if (!(f && f.cancelled)) {
							uni.showToast({ title: (f && f.msg) || '没有选到文件', icon: 'none' });
						}
						return;
					}
					const parsed = parsePrefsFile(f.text);
					if (!parsed.ok) {
						uni.showToast({ title: parsed.msg || '配置文件无效', icon: 'none' });
						return;
					}
					const shortName = String(f.name || '配置文件');
					this.previewData(parsed.data, '配置文件 · ' + (shortName.length > 22 ? shortName.slice(0, 22) + '…' : shortName));
				} catch (e) {
					errorLog.logError(e, 'profile_share.importConfigFile');
					uni.showToast({ title: '读取配置文件失败', icon: 'none' });
				} finally {
					this.mpImporting = false;
				}
			},

			async exportConfigFile() {
				try {
					const r = await exportPrefsFile();
					if (!r || !r.ok) {
						uni.showModal({
							title: '导出失败',
							content: (r && r.msg) || '当前环境不支持导出文件',
							showCancel: false,
							confirmText: '知道了'
						});
						return;
					}
					if (r.viaShell) {
						uni.showModal({
							title: '配置文件已导出',
							content: '已生成 ' + r.name + '，在桌面端弹出的保存窗口里选择位置保存即可。把它发到微信后，在小程序端「设置云同步 → 导入配置文件」里选中导入。',
							showCancel: false,
							confirmText: '好'
						});
						return;
					}
					if (r.path) {
						const shared = sharePrefsFile(r.path);
						uni.showModal({
							title: '配置文件已导出',
							content: shared
								? '已生成 ' + r.name + '，可在系统分享里选「微信 → 文件传输助手」发给自己，再到小程序端「设置云同步 → 导入配置文件」选择它。'
								: '已生成 ' + r.name + '，保存位置：' + r.path + '。把它发到微信后即可在小程序端导入。',
							showCancel: false,
							confirmText: '好'
						});
						return;
					}
					uni.showModal({
						title: '配置文件已导出',
						content: '已生成 ' + r.name + '。把它发到微信（文件传输助手 / 收藏），再到小程序端「设置云同步 → 导入配置文件」里选中即可导入。',
						showCancel: false,
						confirmText: '好'
					});
				} catch (e) {
					errorLog.logError(e, 'profile_share.exportConfigFile');
					uni.showToast({ title: '导出失败', icon: 'none' });
				}
			},

			// #ifndef MP-WEIXIN
			/* ---------------- 云存档（App / 桌面端） ---------------- */
			collectStat() {
				try {
					const best = uni.getStorageSync('passportGameBest') || {};
					const fav = uni.getStorageSync('favoriteCharacterNames');
					const box = uni.getStorageSync('favoriteBoxIds');
					return {
						best: best && typeof best === 'object' ? best : {},
						chars: Array.isArray(fav) ? fav.length : 0,
						boxes: Array.isArray(box) ? box.length : 0
					};
				} catch (e) {
					return null;
				}
			},

			async saveArchive() {
				if (this.archiveBusy) return;
				this.archiveBusy = true;
				try {
					if (!this.token) this.token = encodePrefs(collectPrefs());
					const res = await archiveSave(this.token, {
						code: this.archiveCode,
						pin: this.archivePin,
						stat: this.collectStat()
					});
					if (!res || res.ok !== true) {
						uni.showToast({ title: (res && res.error) || '保存失败，检查一下网络', icon: 'none' });
						return;
					}
					this.archiveCode = res.code;
					try {
						uni.setStorageSync('archiveCode', res.code);
					} catch (e) { /* 忽略 */ }
					copyText(res.code, '存档码已复制：' + res.code);
				} catch (e) {
					errorLog.logError(e, 'profile_share.saveArchive');
					uni.showToast({ title: '保存失败', icon: 'none' });
				} finally {
					this.archiveBusy = false;
				}
			},

			async loadArchive() {
				const code = String(this.archiveCode || '').trim();
				if (!code) {
					uni.showToast({ title: '先填存档码', icon: 'none' });
					return;
				}
				this.loading = true;
				try {
					const res = await archiveLoad(code, this.archivePin);
					if (!res || res.ok !== true) {
						const msg = res && res.error === 'not_found' ? '没有这个存档' : ((res && res.error) || '读不到存档');
						uni.showToast({ title: msg, icon: 'none' });
						return;
					}
					this.sourceLabel = '云存档 ' + String(res.code || code);
					this.previewToken(res.p);
				} catch (e) {
					errorLog.logError(e, 'profile_share.loadArchive');
					uni.showToast({ title: '读取失败', icon: 'none' });
				} finally {
					this.loading = false;
				}
			},

			/* ---------------- 生成（App / 桌面端） ---------------- */
			generateToken() {
				try {
					this.token = encodePrefs(collectPrefs());
					this.code = '';
					this.delCode = '';
				} catch (e) {
					errorLog.logError(e, 'profile_share.generateToken');
					uni.showToast({ title: '生成失败，稍后再试', icon: 'none' });
				}
			},

			copyToken() {
				if (!this.token) return;
				// 备份码带一段说明，之后粘回来时也能从整段文字里认出来
				const text = [
					'【明日方舟通行证查询工具 · 设置备份码】',
					'这是本机偏好设置的备份（主题 / 布局 / 收藏…），换手机或重装后还原方法：',
					'打开工具 →「设置」→「设置备份与迁移」→ 粘贴到「还原我的设置」→ 读取并预览',
					'----- 备份码开始 -----',
					this.token,
					'----- 备份码结束 -----'
				].join('\n');
				copyText(text, '备份码已复制（含说明）');
			},

			copyCode() {
				if (!this.code) return;
				const text = [
					'【明日方舟通行证查询工具 · 设置取回码】' + this.code,
					'还原方法：打开工具 →「设置」→「设置备份与迁移」→ 粘贴到「还原我的设置」→ 读取并预览（30 天内有效）'
				].join('\n');
				copyText(text, '取回码已复制（含说明）');
			},

			async uploadCode() {
				if (this.uploading) return;
				if (!this.token) this.generateToken();
				if (!this.token) return;
				this.uploading = true;
				try {
					const r = await uploadProfile(this.token);
					if (!r.ok) {
						uni.showModal({
							title: '取回码没生成',
							content: r.msg + '。可以直接用上面的备份码还原，效果一样。',
							showCancel: false,
							confirmText: '知道了'
						});
						return;
					}
					this.code = r.code;
					this.delCode = r.del || '';
					try {
						uni.setStorageSync(CODE_CACHE, { code: r.code, del: r.del, at: Date.now() });
					} catch (e) { /* 记不住不影响使用 */ }
					uni.showToast({ title: '取回码已生成', icon: 'success' });
				} catch (e) {
					errorLog.logError(e, 'profile_share.uploadCode');
					uni.showToast({ title: '上传失败', icon: 'none' });
				} finally {
					this.uploading = false;
				}
			},

			/* ---------------- 恢复 ---------------- */
			async restore() {
				const text = String(this.input || '').trim();
				if (!text) {
					uni.showToast({ title: '先粘贴备份码或取回码', icon: 'none' });
					return;
				}
				if (isShortCode(text)) {
					this.loading = true;
					await this.readShortCode(text);
					return;
				}
				// 复制出去的备份码带了一行说明，粘回来时要能从整段文字里认出来
				const token = extractToken(text);
				if (token) {
					this.sourceLabel = '备份码';
					this.previewToken(token);
					return;
				}
				const code = extractShortCode(text);
				if (code) {
					await this.readShortCode(code);
					return;
				}
				uni.showToast({ title: '没认出这段内容', icon: 'none' });
			},

			async readShortCode(code) {
				this.loading = true;
				try {
					const r = await fetchProfile(code);
					if (!r.ok) {
						uni.showToast({ title: r.msg, icon: 'none' });
						return;
					}
					this.sourceLabel = '取回码 ' + String(code).toUpperCase();
					this.previewToken(r.p);
				} catch (e) {
					errorLog.logError(e, 'profile_share.readShortCode');
					uni.showToast({ title: '读取失败', icon: 'none' });
				} finally {
					this.loading = false;
				}
			},

			// #endif
			previewToken(token, label) {
				const data = decodePrefs(token);
				if (!data) {
					uni.showToast({ title: '备份码无效或已损坏', icon: 'none' });
					return;
				}
				this.previewData(data, label || this.sourceLabel || '从备份内容读取');
			},

			previewData(data, label) {
				const cur = collectPrefs();
				const list = diffPrefs(data, cur);
				if (!list.length) {
					uni.showToast({ title: '这份内容里没有可识别的设置', icon: 'none' });
					return;
				}
				this.sourceLabel = label || '从备份内容读取';
				this.incoming = data;
				this.diffList = list;
				this.changeCount = list.filter((d) => !d.same).length;
				this.loading = false;
				uni.pageScrollTo({ scrollTop: 0, duration: 200 });
			},

			applyIncoming() {
				if (!this.incoming || this.applying) return;
				this.applying = true;
				try {
					const r = applyPrefs(this.incoming);
					if (!r.ok) {
						uni.showToast({ title: '没有写入任何设置', icon: 'none' });
						return;
					}
					// 头像设置模块有内存缓存，写入 storage 后必须让它失效
					if (r.keys.indexOf('avatarPrefSettings') >= 0) {
						try { invalidate(); } catch (e) { /* 旧版本没有该导出 */ }
					}
					this.loadTheme();
					this.loadOwn();
					this.incoming = null;
					this.diffList = [];
					uni.showModal({
						title: '已应用',
						content: '写入了 ' + r.n + ' 项个性化设置，返回首页或设置页即可看到效果。',
						showCancel: false,
						confirmText: '好'
					});
				} catch (e) {
					errorLog.logError(e, 'profile_share.applyIncoming');
					uni.showToast({ title: '写入失败', icon: 'none' });
				} finally {
					this.applying = false;
				}
			},

			resetIncoming() {
				this.incoming = null;
				this.diffList = [];
				this.input = '';
				this.loadOwn();
			}
		}
	};
</script>

<style>
	.ps {
		min-height: 100vh;
		padding: 24rpx 32rpx calc(48rpx + env(safe-area-inset-bottom));
		box-sizing: border-box;
	}
	.ps-light {
		--bg: #f7f7f9;
		--card: #ffffff;
		--text: #1c1c1e;
		--sub: #8e8e93;
		--line: #e3e3e8;
		--soft: #f0f0f3;
		--accent: #1c1c1e;
		--accent-text: #ffffff;
		background: var(--bg);
		color: var(--text);
	}
	.ps-dark {
		--bg: #0f0f12;
		--card: #1a1a1f;
		--text: #f2f2f7;
		--sub: #8e8e93;
		--line: #2c2c33;
		--soft: #232329;
		--accent: #f2f2f7;
		--accent-text: #101014;
		background: var(--bg);
		color: var(--text);
	}

	.ps-head {
		display: flex;
		flex-direction: column;
		gap: 12rpx;
		padding: 24rpx 8rpx 32rpx;
	}
	.ps-kicker {
		font-size: 20rpx;
		letter-spacing: 4rpx;
		color: var(--sub);
	}
	.ps-title {
		font-size: 46rpx;
		font-weight: 700;
		letter-spacing: 1rpx;
	}
	.ps-desc {
		font-size: 25rpx;
		line-height: 1.75;
		color: var(--sub);
	}

	.card {
		background: var(--card);
		border-radius: 28rpx;
		padding: 32rpx 28rpx;
		margin-bottom: 24rpx;
		display: flex;
		flex-direction: column;
		gap: 20rpx;
	}
	.card-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}
	.card-title {
		font-size: 30rpx;
		font-weight: 700;
		letter-spacing: 1rpx;
	}
	.card-tag {
		font-size: 21rpx;
		color: var(--sub);
	}
	.card-desc,
	.card-note {
		font-size: 23rpx;
		line-height: 1.7;
		color: var(--sub);
	}

	.diff {
		display: flex;
		flex-direction: column;
	}
	.diff-row {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 20rpx;
		padding: 18rpx 0;
		border-bottom: 1rpx solid var(--line);
	}
	.diff-row:last-child {
		border-bottom: none;
	}
	.diff-name {
		display: flex;
		flex-direction: column;
		gap: 6rpx;
		flex-shrink: 0;
	}
	.diff-label {
		font-size: 26rpx;
		font-weight: 500;
	}
	.diff-group {
		font-size: 19rpx;
		color: var(--sub);
		letter-spacing: 1rpx;
	}
	.diff-value {
		display: flex;
		align-items: center;
		gap: 10rpx;
		flex: 1;
		justify-content: flex-end;
		flex-wrap: wrap;
	}
	.diff-before {
		font-size: 23rpx;
		color: var(--sub);
		text-decoration: line-through;
	}
	.diff-arrow {
		font-size: 22rpx;
		color: var(--sub);
	}
	.diff-after {
		font-size: 24rpx;
		text-align: right;
	}
	.diff-after.muted {
		color: var(--sub);
	}

	.btn-solid {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 88rpx;
		border-radius: 44rpx;
		background: var(--accent);
		margin-top: 8rpx;
	}
	.btn-solid text {
		color: var(--accent-text);
		font-size: 28rpx;
		font-weight: 600;
		letter-spacing: 2rpx;
	}
	.btn-solid.disabled {
		opacity: 0.55;
	}
	.btn-ghost {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 80rpx;
		border-radius: 40rpx;
		border: 1rpx solid var(--line);
	}
	.btn-ghost text {
		font-size: 25rpx;
		color: var(--sub);
	}
	.btn-ghost.small {
		flex: 1;
		height: 72rpx;
	}
	.btn-ghost.disabled {
		opacity: 0.5;
	}
	.row-actions {
		display: flex;
		gap: 20rpx;
	}

	.token-box {
		background: var(--soft);
		border-radius: 20rpx;
		padding: 22rpx;
		display: flex;
		flex-direction: column;
		gap: 14rpx;
	}
	.token-text {
		font-size: 22rpx;
		line-height: 1.65;
		word-break: break-all;
		font-family: ui-monospace, Menlo, monospace;
	}
	.token-meta {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}
	.token-len {
		font-size: 20rpx;
		color: var(--sub);
	}
	.token-copy {
		font-size: 22rpx;
		color: var(--text);
		text-decoration: underline;
	}

	.code-box {
		border: 1rpx dashed var(--line);
		border-radius: 20rpx;
		padding: 24rpx;
		display: flex;
		flex-direction: column;
		gap: 10rpx;
		align-items: center;
	}
	.code-label {
		font-size: 21rpx;
		color: var(--sub);
	}
	.code-value {
		font-size: 56rpx;
		font-weight: 700;
		letter-spacing: 10rpx;
		font-family: ui-monospace, Menlo, monospace;
	}
	.code-foot {
		display: flex;
		align-items: center;
		gap: 24rpx;
	}
	.code-del {
		font-size: 20rpx;
		color: var(--sub);
	}
	.code-hint {
		font-size: 20rpx;
		line-height: 1.6;
		color: var(--sub);
		text-align: center;
		margin-top: 6rpx;
	}

	.input {
		width: 100%;
		box-sizing: border-box;
		min-height: 140rpx;
		background: var(--soft);
		border-radius: 20rpx;
		padding: 22rpx;
		font-size: 24rpx;
		line-height: 1.6;
		color: var(--text);
	}
	.input-ph {
		color: var(--sub);
		font-size: 23rpx;
	}
	/* 单行输入：textarea 那套 min-height 会把 input 撑成一整块 */
	.input-line {
		min-height: 0;
		height: 88rpx;
		padding: 0 22rpx;
		margin-bottom: 14rpx;
		font-size: 25rpx;
	}

	.ps-foot {
		display: block;
		font-size: 20rpx;
		line-height: 1.7;
		color: var(--sub);
		padding: 8rpx 12rpx 0;
		text-align: center;
	}
</style>
