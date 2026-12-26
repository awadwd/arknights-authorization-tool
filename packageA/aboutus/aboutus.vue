<template>
	<view :class="['container', 'theme-' + themeMode]">
		<!-- 顶部Logo和名称 -->
		<view class="header-section">
			<view class="logo-container">
				<image class="app-logo" src="/static/app-logo.png" mode="aspectFit"></image>
			</view>
			<text class="app-name">方舟通行证谷子查询工具</text>
			<!-- #ifndef MP-TOUTIAO -->
			<image class="qq-logo" src="/static/tencent-channel.png"></image><text class="app-version-link" @click="gotofeedbackQQgroup()">QQ交流频道</text>
			<p></p>
			<image class="qq-logo" src="/static/QQ.png"></image><text class="app-version">反馈群：128568825</text>
			<p></p>
			<!-- #endif -->
			<text class="app-version-link" @click="gotoNotice('697a057b1f9139d2e7b9b6a7')">免责声明</text>
			<text class="app-version-link" @click="gotoNotice('697a059bf07d9206ee9a9550')">长期公告</text>
			<text class="app-version-link" @click="gotoNotice('697a04d052987431f1b5d5a7')">隐私政策</text>
			<text class="app-version-link" @click="gotoLicenses()">开源协议说明</text>
			
		</view>

		<!-- #ifndef MP-TOUTIAO -->
		<!-- 开源贡献 -->
		<view class="section">
			<view class="section-header section-header-toggle" @click="githubSectionOpen = !githubSectionOpen">
				<text class="section-title">开源贡献</text>
				<view class="header-right">
					<text class="section-summary">{{ githubSummary }}</text>
					<text class="expand-icon">{{ githubSectionOpen ? '−' : '+' }}</text>
				</view>
			</view>
			<!-- 贡献者头像：常驻显示，不参与折叠 -->
			<view class="section-content github-avatar-zone">
				<view class="grid-container github-avatar-grid" v-if="githubContributors.length">
					<view class="contributor-item" v-for="(c, ci) in githubContributors" :key="ci">
						<view class="avatar-container">
							<image class="contributor-avatar" :src="imgSrc(c.avatar)" mode="aspectFill"></image>
						</view>
						<text class="contributor-name">{{ c.login }}</text>
						<text class="contributor-role">{{ c.count }} 次提交</text>
					</view>
				</view>
				<text class="repo-updated" v-else-if="!githubLoadFailed">贡献者头像加载中…</text>
			</view>
			<!-- 仓库数据卡：可折叠 -->
			<view class="section-content github-detail-zone" v-if="githubSectionOpen">
				<view class="repo-card" v-for="(repo, index) in githubRepos" :key="index" @click.stop="gotoGithubRepo(repo)">
					<view class="repo-head">
						<image class="repo-icon" src="/static/github.png" mode="aspectFit"></image>
						<view class="repo-info">
							<text class="repo-name">{{ repo.name }}</text>
							<text class="repo-desc">{{ repo.desc }}</text>
						</view>
						<text class="repo-arrow">›</text>
					</view>
					<view class="repo-stats">
						<view class="repo-stat">
							<text class="repo-stat-num">{{ repo.stats.stars }}</text>
							<text class="repo-stat-label">Star</text>
						</view>
						<view class="repo-stat">
							<text class="repo-stat-num">{{ repo.stats.forks }}</text>
							<text class="repo-stat-label">Fork</text>
						</view>
						<view class="repo-stat">
							<text class="repo-stat-num">{{ repo.stats.commits }}</text>
							<text class="repo-stat-label">Commit</text>
						</view>
						<view class="repo-stat">
							<text class="repo-stat-num">{{ repo.stats.contributors }}</text>
							<text class="repo-stat-label">贡献者</text>
						</view>
					</view>
				</view>
				<text class="repo-updated" v-if="githubUpdatedAt">数据更新于 {{ githubUpdatedAt }} · 点击仓库卡可{{ linkActionHint() }}</text>
				<text class="repo-fail" v-if="githubLoadFailed">实时数据加载失败，当前展示最近一次缓存</text>
			</view>
		</view>

		<!-- #endif -->
		<!-- 玩家贡献 -->
		<view class="section">
			<view class="section-header">
				<text class="section-title">玩家贡献</text>
			</view>
			<view class="section-content">
				<view class="grid-container">
					<view 
						class="contributor-item" 
						v-for="(contributor, index) in visibleContributors" 
						:key="index"
					>
						<view class="avatar-container">
							<image class="contributor-avatar" :src="imgSrc(contributor.avatar)" mode="aspectFill"></image>
						</view>
						<text class="contributor-name">{{ contributor.name }}</text>
						<text class="contributor-role">{{ contributor.contribution }}</text>
					</view>
					
					<!-- #ifndef MP-TOUTIAO -->
					<view class="contributor-item"  @click="onCarouselItemClick()">
						<view class="avatar-container">
							<image class="contributor-avatar avatar-glyph" src="/static/add.png" mode="aspectFit"></image>
						</view>
						<text class="contributor-name">加入贡献</text>
						<text class="contributor-role">加入玩家贡献</text>
					</view>
					<!-- #endif -->
				</view>
				<view class="expand-section" v-if="allContributors.length > 4">
					<text class="expand-text" @click="toggleExpand('contributors')">
						{{ expandedSections.contributors ? '收起' : `展开全部 ${allContributors.length} 位贡献者` }}
					</text>
					<text class="expand-icon">{{ expandedSections.contributors ? '−' : '+' }}</text>
				</view>
			</view>
		</view>

		<!-- 服务支持 -->
		<view class="section">
			<view class="section-header">
				<text class="section-title">服务支持</text>
			</view>
			<view class="section-content">
				<view class="support-grid">
					<view class="support-item" @click="gotofeedback()">
						<view class="support-icon-container">
							<image class="support-icon" src="/static/questionnaire-tool.png" mode="aspectFit"></image>
						</view>
						<text class="support-name">问题反馈</text>
						<text class="support-desc">遇到问题或有好建议？欢迎反馈</text>
					</view>
					<!-- #ifndef MP-TOUTIAO -->
					<view class="support-item" @click="gotoquestionnaire()">
						<view class="support-icon-container">
							<image class="support-icon" src="/static/notice-icon.png" mode="aspectFit"></image>
						</view>
						<text class="support-name">广告反馈</text>
						<text class="support-desc">遇到广告问题？点击给我们反馈</text>
					</view>
					<view class="support-item" @click="gotoCustomSerachWordquestionnaire()">
						<view class="support-icon-container">
							<image class="support-icon" src="/static/questionnaire-tool.png" mode="aspectFit"></image>
						</view>
						<text class="support-name">外号搜索词征集</text>
						<text class="support-desc">参与征集干员搜索外号词问卷</text>
					</view>
					<!-- #endif -->
					<!-- <view class="support-item">
						<view class="support-icon-container">
							<image class="support-icon" src="/static/support-icon.png" mode="aspectFit"></image>
						</view>
						<text class="support-name">技术支持</text>
						<text class="support-desc">提供稳定的服务支持</text>
					</view> -->
				</view>
			</view>
		</view>
		
		<!-- 开发者信息 -->
		<view class="section">
			<view class="section-header">
				<text class="section-title">开发者</text>
			</view>
			<view class="section-content">
				<view class="grid-container">
					<view 
						class="contributor-item" 
						v-for="(dev, index) in visibleDevelopers" 
						:key="index"
					>
						<view class="avatar-container">
							<image class="contributor-avatar" :src="imgSrc(dev.avatar)" mode="aspectFill"></image>
						</view>
						<text class="contributor-name">{{ dev.name }}</text>
						<text class="contributor-role">{{ dev.role }}</text>
					</view>
				</view>
				<view class="expand-section" v-if="developers.length > 4">
					<text class="expand-text" @click="toggleExpand('developers')">
						{{ expandedSections.developers ? '收起' : `展开全部 ${developers.length} 位开发者` }}
					</text>
					<text class="expand-icon">{{ expandedSections.developers ? '−' : '+' }}</text>
				</view>
			</view>
		</view>

		

		<!-- #ifndef MP-TOUTIAO -->
		<!-- 特别鸣谢 -->
		<view class="section">
			<view class="section-header">
				<text class="section-title">特别鸣谢</text>
			</view>
			<view class="section-content">
				<view class="grid-container">
					<view 
						class="contributor-item" 
						v-for="(thank, index) in visibleThanks" 
						:key="index"
					>
						<view class="avatar-container">
							<image class="contributor-avatar" :src="imgSrc(thank.avatar)" mode="aspectFill"></image>
						</view>
						<text class="contributor-name">{{ thank.name }}</text>
						<text class="contributor-role">{{ thank.role }}</text>
					</view>
				</view>
				<view class="expand-section" v-if="thanks.length > 4">
					<text class="expand-text" @click="toggleExpand('thanks')">
						{{ expandedSections.thanks ? '收起' : `展开全部 ${thanks.length} 位鸣谢` }}
					</text>
					<text class="expand-icon">{{ expandedSections.thanks ? '−' : '+' }}</text>
				</view>
			</view>
		</view>

		<!-- #endif -->
		<!-- 版权信息 -->
		<view class="footer-section">
			<text class="copyright-text">方舟通行证谷子查询工具</text>
			<text class="copyright-text">本工具为玩家自制，与官方无关</text>
		</view>
		<!-- #ifndef MP-TOUTIAO -->
		<!-- QQ 交流频道弹窗 -->
		<view class="qq-modal-mask" v-if="showQQModal" @tap="closeQQModal" @touchmove.stop.prevent>
			<view class="qq-modal" @tap.stop>
				<view class="qq-modal-head">
					<text class="qq-modal-title">QQ 交流频道</text>
					<text class="qq-modal-x" @tap="closeQQModal">✕</text>
				</view>
				<image class="qq-modal-img" :src="qqChannelImage" mode="widthFix" @tap="previewQQChannel"></image>
				<view class="qq-modal-code" @tap="copyQQChannel">
					<text class="qq-code-label">神秘企鹅频道代码：</text>
					<text class="qq-code-val">pd46148437</text>
					<text class="qq-code-btn">{{ qqCopied ? '已复制' : '点我复制' }}</text>
				</view>
				<text class="qq-modal-tip">长按保存图片 并前往神秘企鹅软件识别加入</text>
			</view>
		</view>
		<!-- #endif -->
		<ak-music-bar />
	</view>
</template>

<script>
	import errorLog from "@/utils/errorLog.js";
import { markDailyTask } from "@/utils/dailyTask.js";
import { openLink, linkActionText } from "@/utils/openLink.js";
import { IS_DOUYIN } from "@/utils/platform.js";
import { SELF_HOSTED_BASE } from "@/utils/boxDataSync.js";
	export default {
		data() {
			return {
				expandedSections: {
					developers: false,
					contributors: false,
					thanks: false
				},
				// 主题模式
				themeMode: 'simple',
				// 开发者数据
				developers: [
					{ avatar: 'https://cdn-img.gitcode.com/ce/dc/3c5021e04dcecfe62128e57eed8c46953ee2ec07db99d6f18d3836bebd602703.png?time=1762782076962', name: '黄金洲', role: '项目开发' },
					{ avatar: 'https://cdn-img.gitcode.com/ea/fd/e88a2fd71f3d8ae99826067868c104188f434e56ec299a166f09214b04a72c7e.png?time=1762782475487', name: '小丛子', role: '多语言功能开发' },
				],
				// 玩家贡献者数据（静态兜底名单；有效反馈 >= 3 次的用户由服务端自动补进来）
				contributors: [
					{ avatar: '/static/default-avatar.png', name: '虚位以待', contribution: '虚位以待' },
				],
				// 服务端 /api/contributors 返回的自动上榜名单：[{name, count, lastAt}]
				feedbackContributors: [],
				// 特别鸣谢数据
				thanks: [
					{ avatar: '/static/default-avatar.png', name: 'PRTS Wiki', role: '提供部分干员头像/英文名' },
					{ avatar: '/static/default-avatar.png', name: '明日方舟官方', role: '数据支持' },
					{ avatar: 'https://bkimg.cdn.bcebos.com/pic/b64543a98226cffc1e170998dd565d90f603738dbcd8?x-bce-process=image', name: '森空岛', role: '提供部分非可操控干员头像' },
					{ avatar: 'https://p.qlogo.cn/gh/1045868302/1045868302/40', name: '长沙罗德岛秘密交易中心', role: '赞助/研发'}
				],
				// GitHub 开源贡献数据
				githubRepos: [
					{
						full: 'awadwd/Arknights-Authorization-Tool',
						name: 'Arknights-Authorization-Tool',
						desc: '谷子查询工具主程序仓库',
						url: 'https://github.com/awadwd/Arknights-Authorization-Tool',
						stats: { stars: '--', forks: '--', commits: '--', contributors: '--' }
					},
					{
						full: 'awadwd/arknights-authorization-data',
						name: 'Series-mirror',
						desc: '数据仓库（Series 镜像）',
						url: 'https://github.com/awadwd/arknights-authorization-data',
						stats: { stars: '--', forks: '--', commits: '--', contributors: '--' }
					}
				],
				githubUpdatedAt: '',
				githubLoadFailed: false,
				githubSectionOpen: false,
				// QQ 交流频道弹窗
				showQQModal: false,
				qqCopied: false,
				qqChannelImage: 'https://raw.githubusercontent.com/awadwd/arknights-authorization-data/refs/heads/main/image%2Fb612d42fed38d243f66dfe93aec6c0e2.png'
			}
		},
		computed: {
			// 可见的开发者（根据展开状态）
			visibleDevelopers() {
				return this.expandedSections.developers ? this.developers : this.developers.slice(0, 4);
			},
			// 自动上榜（有效反馈 >= 3 次）优先，后面接静态名单；没有自动名单时保留「虚位以待」
			allContributors() {
				const dyn = this.feedbackContributors.map((c) => ({
					avatar: '/static/default-avatar.png',
					name: c.name,
					contribution: '有效贡献 ' + c.count + ' 次'
				}));
				if (!dyn.length) return this.contributors;
				const seen = new Set(dyn.map((d) => d.name));
				return dyn.concat(this.contributors.filter((c) => c.name !== '虚位以待' && !seen.has(c.name)));
			},
			// 可见的贡献者（根据展开状态）
			visibleContributors() {
				const all = this.allContributors;
				return this.expandedSections.contributors ? all : all.slice(0, 4);
			},
			// 可见的鸣谢（根据展开状态）
			visibleThanks() {
				return this.expandedSections.thanks ? this.thanks : this.thanks.slice(0, 4);
			},
			// 开源贡献折叠状态下的单行摘要
			githubSummary() {
				if (this.githubRepos.some((r) => r.stats.stars === '--')) {
					return this.githubLoadFailed ? '暂无数据' : '加载中…';
				}
				const stars = this.githubRepos.reduce((acc, r) => acc + (r.stats.stars || 0), 0);
				const commits = this.githubRepos.reduce((acc, r) => acc + (r.stats.commits || 0), 0);
				const devs = this.githubContributors.length;
				return `共 ${commits} 次提交 · ${stars} Star${devs ? ` · ${devs} 位开发者` : ''}`;
			},
			// 跨仓库合并去重后的贡献者列表（按提交次数降序）
			githubContributors() {
				const map = new Map();
				this.githubRepos.forEach((repo) => {
					(repo.stats.contribList || []).forEach((c) => {
						const prev = map.get(c.login);
						if (prev) {
							prev.count += c.count;
						} else {
							map.set(c.login, { login: c.login, avatar: c.avatar, count: c.count });
						}
					});
				});
				return Array.from(map.values()).sort((a, b) => b.count - a.count);
			}
		},
		onLoad() {
			// 每日任务打点
			markDailyTask('view_about');
			this.loadThemeSetting();
			this.getAppVersion();
			this.loadGithubStats();
			this.loadFeedbackContributors();
			// 设置分享配置
			    wx.showShareMenu({
			      withShareTicket: true,
			      menus: ['shareAppMessage', 'shareTimeline']
			    });
			  },
			  
			  onShareAppMessage() {
			    return {
			      title: '方舟通行证谷子查询工具-关于我们', // 您可以修改这个标题
			      path: '/packageA/aboutus/aboutus', // 分享路径
			      imageUrl: '' // 如果留空，会自动使用小程序截图
			    }
			  },
			  
			  onShareTimeline() {
			    return {
			      title: '方舟通行证谷子查询工具-关于我们', // 您可以修改这个标题
			      imageUrl: '' // 如果留空，会自动使用小程序截图
			    }
			  },
		
		methods: {
			logError(e, ctx) {
				try {
					errorLog.logError(e, ctx);
				} catch (logErr) {
					console.error('[logError] storage failed:', logErr);
				}
			},

			// ===== 玩家贡献：有效反馈 >= 3 次自动上榜 =====
			// 统计在服务端做（客户端拿不到 feedback.json 全量，也不该拿）：
			//   /api/contributors → { ok, min, list: [{ name, count, lastAt }] }
			// 这里只负责取、缓存 10 分钟、失败静默。
			loadFeedbackContributors() {
				const CACHE_KEY = 'feedback_contributors_cache_v1';
				const TTL = 10 * 60 * 1000;
				let cached = null;
				try {
					const raw = uni.getStorageSync(CACHE_KEY);
					if (raw && raw.at && Array.isArray(raw.list)) cached = raw;
				} catch (e) {}
				if (cached) {
					this.feedbackContributors = cached.list;
					if (Date.now() - cached.at < TTL) return;
				}
				uni.request({
					url: SELF_HOSTED_BASE + '/api/contributors',
					method: 'GET',
					timeout: 6000,
					success: (res) => {
						let d = res && res.data;
						if (typeof d === 'string') {
							try { d = JSON.parse(d); } catch (e) { d = null; }
						}
						if (!d || !d.ok || !Array.isArray(d.list)) return;
						// 再做一层防守：服务端字段异常时不要把空名字渲染上去
						this.feedbackContributors = d.list
							.filter((c) => c && String(c.name || '').trim() && Number(c.count) >= 3)
							.map((c) => ({ name: String(c.name).trim(), count: Number(c.count), lastAt: c.lastAt || '' }));
						try {
							uni.setStorageSync(CACHE_KEY, { at: Date.now(), list: this.feedbackContributors });
						} catch (e) {}
					},
					fail: () => {
						// 接口未部署 / 断网：保留缓存或静态名单，不给用户弹任何错误
					}
				});
			},

			// ===== GitHub 开源贡献 =====
			loadGithubStats() {
				const CACHE_KEY = 'github_stats_cache_v2'; // v2：含贡献者头像列表
				const TTL = 3 * 60 * 60 * 1000; // 3 小时缓存
				let cached = null;
				try {
					const raw = uni.getStorageSync(CACHE_KEY);
					if (raw && raw.time && raw.data) cached = raw;
				} catch (e) {}
				// 有缓存先展示（无论新鲜与否），再决定是否刷新
				if (cached) {
					this.applyGithubStats(cached.data, cached.time);
					if (Date.now() - cached.time < TTL) return;
				}
				this.fetchGithubStats().then(({ data, time }) => {
					this.githubLoadFailed = false;
					this.applyGithubStats(data, time);
					try { uni.setStorageSync(CACHE_KEY, { time, data }); } catch (e) {}
				}).catch((err) => {
					console.error('[github] 加载开源贡献数据失败:', err);
					// 完全没有缓存可展示时提示失败；有旧缓存则静默保留
					if (!cached) this.githubLoadFailed = true;
				});
			},

			fetchGithubStats() {
				const time = Date.now();
				return Promise.all(this.githubRepos.map((repo) => this.fetchOneRepoStats(repo.full)))
					.then((list) => ({ data: list, time }));
			},

			fetchOneRepoStats(fullName) {
				// 优先走自建 Cloudflare API（域名已在白名单，服务端缓存 GitHub 数据+代理头像）
				const selfUrl = 'https://arknightsauthorizationseriesdata-editor.pages.dev/api/github-stats?repo=' + encodeURIComponent(fullName);
				return new Promise((resolve, reject) => {
					uni.request({
						url: selfUrl,
						method: 'GET',
						timeout: 10000,
						success: (res) => {
							if (res.statusCode === 200 && res.data && res.data.stars !== undefined) {
								resolve({
									stars: res.data.stars,
									forks: res.data.forks,
									commits: res.data.commits,
									contributors: res.data.contributors,
									contribList: (res.data.contribList || []).map((c) => ({
										login: c.login,
										avatar: c.avatar || '/static/default-avatar.png',
										count: c.count || 0
									}))
								});
							} else {
								reject(new Error('self api status ' + res.statusCode));
							}
						},
						fail: (err) => reject(err)
					});
				}).catch(() => this.fetchOneRepoStatsDirect(fullName)); // 自建 API 失败时回退直连 GitHub
			},

			fetchOneRepoStatsDirect(fullName) {
				const base = 'https://api.github.com/repos/' + fullName;
				const header = { 'Accept': 'application/vnd.github+json' };
				const req = (url) => new Promise((resolve) => {
					uni.request({
						url,
						method: 'GET',
						header,
						timeout: 10000,
						success: (res) => resolve(res),
						fail: () => resolve(null)
					});
				});
				return Promise.all([
					req(base),
					req(base + '/commits?per_page=1'),
					req(base + '/contributors?per_page=1&anon=1'),
					req(base + '/contributors?per_page=8')
				]).then(([info, commits, contribs, contribList]) => {
					if (!info || info.statusCode !== 200 || !info.data) {
						throw new Error('repo api failed: ' + fullName);
					}
					// 贡献者头像列表（真实账号，含头像与提交次数）
					let contribListData = [];
					if (contribList && contribList.statusCode === 200 && Array.isArray(contribList.data)) {
						contribListData = contribList.data
							.filter((c) => c && c.login)
							.map((c) => ({ login: c.login, avatar: c.avatar_url || '/static/default-avatar.png', count: c.contributions || 0 }));
					}
					return {
						stars: info.data.stargazers_count || 0,
						forks: info.data.forks_count || 0,
						commits: this.parseLastPage(commits ? commits.header : null),
						contributors: this.parseLastPage(contribs ? contribs.header : null),
						contribList: contribListData
					};
				});
			},

			// 从 Link 响应头解析总条数（per_page=1 时最后一页页码即总数）
			parseLastPage(headerObj) {
				if (!headerObj) return '--';
				const link = headerObj.Link || headerObj.link || '';
				const m = link.match(/page=(\d+)>;\s*rel="last"/);
				return m ? Number(m[1]) : 1;
			},

			applyGithubStats(data, time) {
				if (!Array.isArray(data)) return;
				this.githubRepos.forEach((repo, i) => {
					if (data[i]) this.$set ? this.$set(repo, 'stats', data[i]) : (repo.stats = data[i]);
				});
				const d = new Date(time);
				const pad = (n) => (n < 10 ? '0' + n : '' + n);
				this.githubUpdatedAt = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
			},

			// 仓库卡的点击动作文案（App / H5 = 打开链接，小程序 = 复制链接）
			linkActionHint() {
				return linkActionText();
			},
			
			gotoGithubRepo(repo) {
				if (IS_DOUYIN) return;
				openLink(repo && repo.url);
			},
			// 意见反馈：走站内表单，直接进服务端审核队列（不再跳腾讯问卷）
			gotofeedback() {
				uni.navigateTo({
					url: '/packageA/feedback/feedback',
					fail: () => {
						uni.showToast({ title: '打开失败，请稍后重试', icon: 'none' });
					}
				});
			},
			
			gotofeedbackQQgroup() {
				if (IS_DOUYIN) return;
				this.qqCopied = false;
				this.showQQModal = true;
			},
			closeQQModal() {
				this.showQQModal = false;
			},
			previewQQChannel() {
				const url = this.qqChannelImage;
				// #ifdef MP-WEIXIN
				// 微信内用 wx.previewImage 打开原图，可长按保存/识别
				wx.previewImage({
					urls: [url],
					current: url,
					fail: () => {
						uni.showToast({ title: '图片预览失败', icon: 'none' });
					}
				});
				// #endif
				// #ifndef MP-WEIXIN
				uni.previewImage({
					urls: [url],
					current: url,
					fail: () => {
						// #ifdef APP-PLUS
						plus.runtime.openURL(url);
						// #endif
						// #ifdef H5
						window.open(url);
						// #endif
					}
				});
				// #endif
			},
			copyQQChannel() {
				uni.setClipboardData({
					data: 'pd46148437',
					success: () => {
						this.qqCopied = true;
						uni.showToast({ title: '频道代码已复制', icon: 'none' });
						setTimeout(() => { this.qqCopied = false; }, 2500);
					},
					fail: () => {
						uni.showToast({ title: '复制失败，请长按手动复制', icon: 'none' });
					}
				});
			},
			
			gotogithubmainrepo() {
				openLink("https://github.com/awadwd/Arknights-Authorization-Tool");
			},
			
			gotogithubdatabaserepo() {
				openLink("https://github.com/awadwd/arknights-authorization-data");
			},
			
			// 跳转到公告页面（新增方法）
			gotoNotice(id) {
				if (id) {
					uni.navigateTo({
						url: `/packageA/more-notice/more-notice?id=${id}&isLeftPanelCollapsed=true`
					});
				} else {
					uni.navigateTo({
						url: '/packageA/more-notice/more-notice'
					});
				}
			},
			
			// 开源协议与素材来源（卡面版式、立绘、游戏素材的授权范围都写在那一页）
			gotoLicenses() {
				uni.navigateTo({
					url: '/packageA/licenses/licenses',
					fail() { uni.showToast({ title: '打不开协议页', icon: 'none' }); }
				});
			},

			// 获取应用版本
			getAppVersion() {
				this.appVersion = '1.4.5.3';
			},

			// 加载主题设置
				loadThemeSetting() {
					try {
						const themeMode = uni.getStorageSync('themeMode');
						if (themeMode && (themeMode === 'simple' || themeMode === 'ak' || themeMode === 'ark' || themeMode === 'jieyuan' || themeMode === 'liquid' || themeMode === 'liquidDark')) {
							this.themeMode = themeMode;
						} else {
							this.themeMode = 'simple';
						}
						// 4月1日愚人节彩蛋 - 仅在当日首次触发
						const now = new Date();
						const month = now.getMonth() + 1;
						const day = now.getDate();
						const year = now.getFullYear();
						
						if (month === 4 && day === 1) {
							// 检查是否已在今天触发过
							const aprilFoolsTriggered = uni.getStorageSync('aprilFoolsTriggered');
							const triggeredDate = aprilFoolsTriggered ? aprilFoolsTriggered.date : null;
							const today = `${year}-04-01`;
							
							// 如果今天还没触发过，则触发
							if (triggeredDate !== today) {
								this.themeMode = 'jieyuan';
								uni.showToast({
									title:'博士，愚人节快乐~',
									icon:'error'
								});
								// 记录今天已触发
								uni.setStorageSync('aprilFoolsTriggered', { date: today, triggered: true });
							}
						}
						console.log('加载主题设置:', this.themeMode);
					} catch (e) {
						this.logError(e);
						console.error('加载主题设置失败:', e);
						this.themeMode = 'simple';
					}
				},
			
			// 切换展开状态
			toggleExpand(section) {
				this.expandedSections[section] = !this.expandedSections[section];
			},
			
			
			onCarouselItemClick() {
				if (IS_DOUYIN) return;
				// 轮播图固定跳转链接（App / H5 直接打开，小程序复制）
				openLink("https://afdian.com/a/AuthorizationSeries");
			},
			
			//跳转至微信小程序问卷页面
			gotoquestionnaire() {
				if (IS_DOUYIN) return;
				// #ifdef MP-WEIXIN
				wx.openEmbeddedMiniProgram({
				appId: 'wxebadf544ddae62cb',
				path: 'pages/webview/index?sid=25128247&hash=3578&navigateBackMiniProgram=true',});
				// #endif
				// #ifdef H5
				window.open('https://wj.qq.com/s2/24775309/7022/')
				// #endif
				
				// #ifdef APP-PLUS
				plus.runtime.openURL('https://wj.qq.com/s2/24775309/7022/')
				// #endif
			},
			
			gotoCustomSerachWordquestionnaire(){
				if (IS_DOUYIN) return;
				// #ifdef MP-WEIXIN
				wx.openEmbeddedMiniProgram({
					appId: 'wxebadf544ddae62cb',
					path: 'pages/webview/index?sid=24662080&hash=738a&navigateBackMiniProgram=true',
				});
				// #endif
				
				// #ifdef H5
				window.open('https://wj.qq.com/s2/24662080/738a/')
				// #endif
				
				// #ifdef APP-PLUS
				plus.runtime.openURL('https://wj.qq.com/s2/24662080/738a/')
				// #endif
			}
		}
	}
</script>

<style scoped>
	.container {
		padding: 30rpx;
		background-color: #f5f5f5;
		min-height: 100vh;
	}

	/* 顶部区域 */
	.header-section {
		background-color: #fff;
		border-radius: 16rpx;
		padding: 40rpx 30rpx;
		text-align: center;
		margin-bottom: 30rpx;
		box-shadow: 0 4rpx 20rpx rgba(0, 0, 0, 0.05);
	}

	.logo-container {
		width: 120rpx;
		height: 120rpx;
		border-radius: 24rpx;
		display: flex;
		align-items: center;
		justify-content: center;
		margin: 0 auto 20rpx;
	}

	.app-logo {
		width: 60rpx;
		height: 60rpx;
	}
	
	.qq-logo {
		width: 30rpx;
		height: 30rpx;
	}

	.app-name {
		font-size: 32rpx;
		font-weight: bold;
		color: #333;
		display: block;
		margin-bottom: 10rpx;
	}

	.app-version {
		font-size: 26rpx;
		color: #999;
	}
	
	.app-version-link {
		font-size: 26rpx;
		color: #409EFF;
		margin: 0 10rpx;
		text-decoration: underline;
	}
	
	.app-version-link:active {
		opacity: 0.7;
	}

	/* 分区样式 */
	.section {
		background-color: #fff;
		border-radius: 16rpx;
		margin-bottom: 30rpx;
		overflow: hidden;
		box-shadow: 0 4rpx 20rpx rgba(0, 0, 0, 0.05);
	}

	/* 开源贡献 */
	.repo-card {
		background-color: #f8f9fa;
		border: 1rpx solid #ebeef5;
		border-radius: 16rpx;
		padding: 24rpx;
		margin-bottom: 20rpx;
	}

	.repo-card:active {
		background-color: #f0f7ff;
	}

	.repo-card:last-child {
		margin-bottom: 0;
	}

	.repo-head {
		display: flex;
		align-items: center;
		margin-bottom: 20rpx;
	}

	.repo-icon {
		width: 40rpx;
		height: 40rpx;
		margin-right: 16rpx;
	}

	.repo-info {
		flex: 1;
		display: flex;
		flex-direction: column;
	}

	.repo-name {
		font-size: 26rpx;
		font-weight: bold;
		color: #333;
	}

	.repo-desc {
		font-size: 22rpx;
		color: #999;
		margin-top: 4rpx;
	}

	.repo-arrow {
		font-size: 36rpx;
		color: #c0c4cc;
	}

	.repo-stats {
		display: flex;
	}

	.repo-stat {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
	}

	.repo-stat-num {
		font-size: 30rpx;
		font-weight: bold;
		color: #409EFF;
	}

	.repo-stat-label {
		font-size: 20rpx;
		color: #999;
		margin-top: 4rpx;
	}

	.repo-updated {
		display: block;
		text-align: center;
		font-size: 20rpx;
		color: #c0c4cc;
		margin-top: 16rpx;
	}

	.repo-fail {
		display: block;
		text-align: center;
		font-size: 20rpx;
		color: #E6A23C;
		margin-top: 10rpx;
	}

	/* 开源贡献折叠头 */
	.section-header-toggle {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.header-right {
		display: flex;
		align-items: center;
	}

	.section-summary {
		font-size: 22rpx;
		color: #999;
		margin-right: 12rpx;
	}

	/* 贡献者头像常驻区 */
	.github-avatar-zone {
		padding-top: 24rpx;
		padding-bottom: 10rpx;
	}

	.github-avatar-grid {
		margin-bottom: 0;
	}

	/* 可折叠的仓库数据卡区 */
	.github-detail-zone {
		padding-top: 0;
	}

	.section-header {
		padding: 25rpx 30rpx;
		border-bottom: 1rpx solid #f0f0f0;
		background-color: #fafafa;
	}

	.section-title {
		font-size: 30rpx;
		font-weight: bold;
		color: #333;
	}

	.section-content {
		padding: 30rpx;
	}

	/* 网格布局 */
	.grid-container {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		gap: 30rpx 20rpx;
		margin-bottom: 20rpx;
	}

	/* 贡献者项目 */
	.contributor-item {
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
	}

	.avatar-container {
		width: 100rpx;
		height: 100rpx;
		border-radius: 50%;
		background-color: #f0f0f0;
		display: flex;
		align-items: center;
		justify-content: center;
		margin-bottom: 15rpx;
		overflow: hidden;
	}

	.contributor-avatar {
		width: 100%;
		height: 100%;
		display: block;
	}

	/* 图标型头像（加号占位图）：保持图形比例并留出安全边距 */
	.avatar-glyph {
		width: 60%;
		height: 60%;
	}

	.contributor-name {
		font-size: 24rpx;
		color: #333;
		font-weight: 500;
		margin-bottom: 5rpx;
		line-height: 1.2;
	}

	.contributor-role {
		font-size: 20rpx;
		color: #666;
		line-height: 1.2;
	}

	/* 展开/收起区域 */
	.expand-section {
		display: flex;
		align-items: center;
		justify-content: center;
		padding-top: 20rpx;
		border-top: 1rpx solid #f5f5f5;
		color: #409EFF;
		font-size: 26rpx;
	}

	.expand-text {
		margin-right: 10rpx;
	}

	.expand-icon {
		font-size: 24rpx;
		font-weight: bold;
	}

	/* 服务支持网格 */
	.support-grid {
		display: grid;
		grid-template-columns: repeat(2, 1fr);
		gap: 30rpx;
	}

	.support-item {
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		padding: 25rpx 20rpx;
		background-color: #f8f9fa;
		border-radius: 12rpx;
	}

	.support-icon-container {
		width: 80rpx;
		height: 80rpx;
		border-radius: 16rpx;
		display: flex;
		align-items: center;
		justify-content: center;
		margin-bottom: 15rpx;
	}

	.support-icon {
		width: 40rpx;
		height: 40rpx;
	}

	.support-name {
		font-size: 26rpx;
		color: #333;
		font-weight: 500;
		margin-bottom: 8rpx;
	}

	.support-desc {
		font-size: 22rpx;
		color: #666;
		line-height: 1.3;
	}

	/* 底部版权 */
	.footer-section {
		text-align: center;
		padding: 30rpx 0;
	}

	.copyright-text {
		font-size: 24rpx;
		color: #999;
		display: block;
		margin-bottom: 10rpx;
	}

	.copyright-text:last-child {
		margin-bottom: 0;
	}

	/* 响应式调整 */
	@media (max-width: 750rpx) {
		.grid-container {
			grid-template-columns: repeat(2, 1fr);
			gap: 40rpx 30rpx;
		}
		
		.support-grid {
			grid-template-columns: 1fr;
		}
	}/* ========== 界园风格 ========== */
	.container.theme-jieyuan {
		background-color: #FAF3E0;
	}
	.container.theme-jieyuan .header-section,
	.container.theme-jieyuan .about-content,
	.container.theme-jieyuan .section-card,
	.container.theme-jieyuan .footer-section,
	.container.theme-jieyuan .developers-list,
	.container.theme-jieyuan .section-item {
		background: rgba(255, 255, 255, 0.9);
		border: 1rpx solid rgba(226, 88, 132, 0.15);
	}
	.container.theme-jieyuan .app-name {
		background: linear-gradient(90deg, #e25884, #399383);
		-webkit-background-clip: text;
		-webkit-text-fill-color: transparent;
	}
	.container.theme-jieyuan .app-version,
	.container.theme-jieyuan .app-version-link { color: #333; }
	.container.theme-jieyuan .section-title,
	.container.theme-jieyuan .section-text,
	.container.theme-jieyuan .section-content { color: #333; }
	.container.theme-jieyuan .section-toggle { color: #399383; }
	.container.theme-jieyuan .copyright-text { color: #888; }
	.container.theme-jieyuan .developer-name { color: #e25884; }

	/* ========== QQ 交流频道弹窗 ========== */
	.qq-modal-mask {
		position: fixed;
		left: 0;
		top: 0;
		right: 0;
		bottom: 0;
		background: rgba(0, 0, 0, 0.62);
		z-index: 9999;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 40rpx;
		box-sizing: border-box;
	}
	.qq-modal {
		width: 100%;
		max-width: 640rpx;
		background: #ffffff;
		border-radius: 24rpx;
		padding: 28rpx;
		box-sizing: border-box;
	}
	.qq-modal-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 20rpx;
	}
	.qq-modal-title {
		font-size: 32rpx;
		font-weight: 700;
		color: #222222;
	}
	.qq-modal-x {
		font-size: 30rpx;
		color: #999999;
		padding: 4rpx 12rpx;
	}
	.qq-modal-img {
		width: 100%;
		display: block;
		border-radius: 16rpx;
		background: #f2f2f2;
	}
	.qq-modal-code {
		margin-top: 22rpx;
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		padding: 18rpx 20rpx;
		border-radius: 16rpx;
		background: rgba(64, 158, 255, 0.10);
	}
	.qq-code-label {
		font-size: 26rpx;
		color: #444444;
	}
	.qq-code-val {
		font-size: 28rpx;
		font-weight: 700;
		color: #1677ff;
		letter-spacing: 1rpx;
		margin-right: 16rpx;
	}
	.qq-code-btn {
		margin-left: auto;
		font-size: 24rpx;
		font-weight: 600;
		color: #ffffff;
		background: #1677ff;
		border-radius: 999rpx;
		padding: 8rpx 20rpx;
	}
	.qq-modal-tip {
		display: block;
		margin-top: 14rpx;
		text-align: center;
		font-size: 22rpx;
		color: #98a2b3;
		line-height: 1.6;
	}
	/* 弹窗主题适配 */
	.container.theme-ark .qq-modal,
	.container.theme-liquidDark .qq-modal { background: #1b1d1e; }
	.container.theme-ark .qq-modal-title,
	.container.theme-liquidDark .qq-modal-title { color: #ecebe6; }
	.container.theme-liquidDark .qq-modal { background: #191d27; }
	.container.theme-ark .qq-code-label,
	.container.theme-liquidDark .qq-code-label { color: #c9c8c3; }
	.container.theme-ark .qq-code-val,
	.container.theme-liquidDark .qq-code-val { color: #7ab3ff; }
	.container.theme-ark .qq-code-btn,
	.container.theme-liquidDark .qq-code-btn { color: #131415; background: #7ab3ff; }
	.container.theme-ak .qq-modal { background: #fdfdfb; }
	.container.theme-ak .qq-modal-title { color: #1b1d1f; }
	.container.theme-liquid .qq-modal { background: #f7f9fc; }
	.container.theme-jieyuan .qq-modal { background: #fffdf7; border: 1rpx solid rgba(226, 88, 132, 0.18); }
	.container.theme-jieyuan .qq-modal-title { color: #333333; }
	.container.theme-jieyuan .qq-code-val { color: #e25884; }
	.container.theme-jieyuan .qq-code-btn { background: #e25884; }
</style>
