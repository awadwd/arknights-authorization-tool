<template>
	<view class="custom-nav-bar" :class="'theme-' + themeMode" :style="'padding-top: ' + statusBarHeight + 'px'">
		<view class="nav-content">
			<view class="nav-left" v-if="mShow('ends')">
				<view class="nav-switch-btn" @click="goToArknightsEnds">
					<text class="nav-switch-text">终末地</text>
				</view>
			</view>
			<view class="nav-search-box" v-if="mShow('search')" @click="goToFuncSearch">
				<image class="nav-search-icon" src="/static/search-icon.png" mode="aspectFit"></image>
				<text class="nav-search-text">搜索功能...</text>
			</view>
			<view class="nav-right"></view>
		</view>
	</view>
	<view :class="['container', 'theme-' + themeMode]" :style="containerStyle">
		<!-- 首页正文：靠 CSS order 支持模块移位，工具顺序不在其中 -->
		<view class="home-flow">
		<!-- 公告骨架：公告是异步拉回来的，以前没数据就整块不渲染，内容一到会把下面
		     所有模块整体往下顶一次 —— 首屏那一下跳变很显眼。这里先用等高的灰条占位，
		     数据回来原地替换，布局不动。 -->
		<view
			class="notice-section sk-notice"
			v-if="mShow('notice') && showNotice && noticeLoading && !noticeContent"
			:style="{ order: mOrder('notice') }"
		>
			<view class="sk-notice-head">
				<view class="sk-block sk-sq"></view>
				<view class="sk-block sk-title"></view>
			</view>
			<view class="sk-block sk-bar"></view>
			<view class="sk-block sk-line" style="width: 96%"></view>
			<view class="sk-block sk-line" style="width: 62%"></view>
		</view>

		<!-- 公告栏 -->
		<view class="notice-section" v-if="mShow('notice') && noticeContent && showNotice" :style="{ order: mOrder('notice') }">
			<view class="notice-header">
				<!-- 关闭按钮已去掉：要关公告去「设置 → 首页模块」关，避免误触后找不回来 -->
				<image class="notice-icon" src="/static/notice-icon.png" mode="aspectFit"></image>
				<text class="notice-title">公告</text>
				<!-- 展开/收起按钮 -->
				<view class="notice-toggle" @click.stop="toggleNoticeSection">
					<text class="toggle-text">{{ noticeSectionExpanded ? '收起' : '展开' }}</text>
					<image class="toggle-icon" :class="{ 'rotate': !noticeSectionExpanded }" src="/static/arrow-down.png" mode="aspectFit"></image>
				</view>
			</view>

			<!-- 滚动公告栏和公告内容在展开时显示 -->
			<view class="notice-expandable" :class="{ 'expanded': noticeSectionExpanded, 'collapsed': !noticeSectionExpanded }">
				<!-- 滚动公告栏 -->
				<view class="notice-bar-container">
					<uni-notice-bar
						show-icon
						scrollable
						show-get-more @getmore="gotoMoreNotice()" more-text="查看更多>" :more-color="noticeBarTheme.more"
						:text="moreNoticeContent"
						:speed="75"
						:background-color="noticeBarTheme.bg"
						:color="noticeBarTheme.color"
						show-close
					></uni-notice-bar>
				</view>

				<view class="notice-content">
					<view
						class="notice-text"
						:class="{ 'text-collapsed': !noticeExpanded && noticeOverflow, 'text-expanded': noticeExpanded }"
						ref="noticeText"
					>
						<rich-text class="notice-rich" :nodes="noticeHtml" user-select></rich-text>
					</view>
					<view class="notice-expand">
						<!-- 这个button用于将展开收起顶至右侧 -->
						<button
							style="width: 80%;"
						></button>
						<button
							class="expand-btn"
							v-if="noticeOverflow"
							@click="toggleNoticeExpand"
						>
							{{ noticeExpanded  ? '收起 ↑' : '展开 ↓' }}
						</button>
					</view>
				</view>
			</view>
		</view>

		<!-- Banner 与近期消息：版式可在「设置 → 首页模块管理 → 近期消息样式」切换
		     merged：主图在左，状态卡贴在 Banner 右侧（主图右侧本来就基本是空白）
		     card  ：Banner 单独一行，近期消息单独一条横卡
		     两者都隐藏时整行不渲染；只显示一个时它自己撑满。 -->
		<view
			class="media-row"
			:class="recentStyle === 'card' ? 'is-stacked' : 'is-merged'"
			v-if="(mShow('banner') && (carouselImages.length > 0 || bannerLoading)) || (mShow('recent') && homeNotices.length)"
			:style="{ order: Math.min(mOrder('banner'), mOrder('recent')) }"
		>
		<!-- 轮播图 -->
		<view
			class="carousel-section media-main"
			:style="{ order: mOrder('banner') }"
			v-if="mShow('banner') && (carouselImages.length > 0 || bannerLoading)"
		>
			<!-- key 用图片地址而不是下标：轮播数据是异步回来再替换的，用下标当 key 会让
			     swiper 复用旧节点、在 attached 阶段拿到已被回收的节点
			     （we分析 里那批 WAWebview attachedCb「tagName of null」就是这么来的）。
			     只有两张以上才开 circular，单图时循环没有意义，还会多挂一个克隆节点。 -->
			<swiper v-if="carouselImages.length > 0" class="carousel" indicator-dots="true" autoplay="true" interval="3000" duration="500" :circular="carouselImages.length > 1">
				<swiper-item v-for="(image, index) in carouselImages" :key="image.localSrc || image.imageUrl || index">
					<!-- 套一层裁剪窗口：并排时图片要「左对齐 + 只裁右边」，
					     aspectFill 是居中裁的，只能把图本身做宽、再用这层 overflow 切掉右缘 -->
					<view class="carousel-crop">
						<image class="carousel-image" :src="image.localSrc || image.imageUrl" mode="aspectFill" @load="onCarouselImageLoad(index)" @click="onCarouselItemClick(image)"></image>
					</view>
				</swiper-item>
			</swiper>
			<!-- 骨架：数据没回来时给一条和真图等高的灰块（原地替换，布局不塌）；
			     数据回来了但首图还在下载时，改用绝对定位遮罩盖住 swiper，首图 load 后淡出。
			     两条路都避免「先白一下，再把下面内容整体顶开」的割裂感。 -->
			<view class="sk-media" v-if="bannerLoading && !carouselImages.length"></view>
			<view class="sk-media is-mask" v-if="bannerLoading && carouselImages.length"></view>
			<!-- 旗舰店入口不放在图上：主图右下角正好是角色立绘，盖什么都难看。
			     入口挪到右侧状态卡底部（见 .rc-shop），保留「点主图也进店」的分流。 -->
		</view>

		<!-- 右侧窄卡还没数据时先占住这条宽度：否则主图会先撑满整行，
		     数据一到又缩成 3/4，比「先空着」更跳 -->
		<view
			class="recent-card media-side sk-side"
			v-if="bannerLoading && recentStyle === 'merged' && mShow('recent') && !homeNotices.length"
		></view>

		<!-- 近期消息 · 并排版：窄栏竖卡（标签 / 标题 / 日期 / 倒计时主体 / 看其他活动） -->
		<view
			class="recent-card media-side"
			:class="{ 'is-solo': !(mShow('banner') && carouselImages.length > 0) }"
			:style="{ order: mOrder('recent') }"
			v-if="recentStyle === 'merged' && mShow('recent') && homeNotices.length"
		>
			<swiper
				v-if="homeNotices.length"
				class="notice-swiper notice-swiper-side"
				vertical
				:current="noticeIndex"
				:autoplay="homeNotices.length > 1"
				:interval="noticeRotateMs"
				:circular="homeNotices.length > 1"
				:duration="420"
				@change="onNoticeChange"
			>
				<swiper-item v-for="n in homeNotices" :key="n.key">
					<view class="rn-row is-slide" @click="onHomeNoticeClick(n)">
						<view class="rc-badge" :class="n.badgeClass">
							<text class="rc-badge-text">{{ n.badge }}</text>
						</view>
						<text class="rc-title">{{ n.title }}</text>
						<text class="rc-date" v-if="n.date">{{ n.date }}</text>
						<text class="rc-delta" v-if="n.delta" :class="{ 'is-hot': n.hot, 'is-past': n.past }">{{ n.delta }}</text>
						<text class="rc-delta2" v-if="n.delta2">{{ n.delta2 }}</text>
						<view class="rc-cta" v-if="n.cta">
							<text class="rc-cta-text">{{ n.cta }}</text>
							<view class="rc-chevron"></view>
						</view>
					</view>
				</swiper-item>
			</swiper>
			<!-- 旗舰店入口挪进卡片：压在主图上会挡住人物立绘，放在这里既不遮画面，
			     又用「←」明确告诉用户左边那张主图就是逛店入口 —— 点这行也直接进店。
			     banner 被关掉时（is-solo）没有主图可指，箭头去掉，这行自己当入口。 -->
			<!-- #ifndef MP-TOUTIAO -->
			<view class="rc-shop" @click.stop="onRecentEventClick">
				<text class="rc-shop-arrow" v-if="mShow('banner') && carouselImages.length > 0">←</text>
				<text class="rc-shop-text">{{ (mShow('banner') && carouselImages.length > 0) ? '点主图逛旗舰店' : '逛旗舰店' }}</text>
				<view class="rc-chevron" v-if="!(mShow('banner') && carouselImages.length > 0)"></view>
			</view>
			<!-- #endif -->
			<!-- 翻动指示圆点：像 banner 的 indicator-dots 那样贴在卡片最右边竖排，
			     按 noticeIndex 高亮；点圆点也能直接切到对应那条 -->
			<view class="notice-dots" v-if="homeNotices.length > 1">
				<view
					class="notice-dot-hit"
					v-for="(n, i) in homeNotices"
					:key="'dot-' + n.key"
					@click.stop="onNoticeDotClick(i)"
				>
					<view class="notice-dot" :class="{ 'is-active': i === noticeIndex }"></view>
				</view>
			</view>
		</view>

		<!-- 近期消息 · 横条版：标签 | 标题+日期 | 倒计时+入口 -->
		<view
			class="recent-card recent-wide"
			:style="{ order: mOrder('recent') }"
			v-if="recentStyle === 'card' && mShow('recent') && homeNotices.length"
		>
			<swiper
				v-if="homeNotices.length"
				class="notice-swiper notice-swiper-wide"
				vertical
				:autoplay="homeNotices.length > 1"
				:interval="noticeRotateMs"
				:circular="homeNotices.length > 1"
				:duration="420"
			>
				<swiper-item v-for="n in homeNotices" :key="n.key">
					<view class="rw-row is-slide" @click="onHomeNoticeClick(n)">
						<view class="rc-badge" :class="n.badgeClass">
							<text class="rc-badge-text">{{ n.badge }}</text>
						</view>
						<view class="rw-mid">
							<text class="rw-title">{{ n.title }}</text>
							<text class="rw-date" v-if="n.date">{{ n.date }}</text>
						</view>
						<view class="rw-right">
							<text class="rw-delta" v-if="n.delta" :class="{ 'is-hot': n.hot, 'is-past': n.past }">{{ n.delta }}</text>
							<text class="rw-delta2" v-if="n.delta2">{{ n.delta2 }}</text>
							<view class="rc-cta" v-if="n.cta">
								<text class="rc-cta-text">{{ n.cta }}</text>
								<view class="rc-chevron"></view>
							</view>
						</view>
					</view>
				</swiper-item>
			</swiper>
		</view>

		</view>
		<!-- 工具箱功能区域 -->
		<view :class="['tools-section', 'layout-' + homeLayout]" :style="{ order: fixedOrder('tools') }">
			<view class="tools-header">
				<text class="tools-title">{{ homeLayout === 'minimal' ? '核心功能' : '明日方舟通行证-工具箱' }}</text>
				<view class="tools-manage-btn" @click="toggleToolManagement">
					<text class="manage-text">{{ isEditingTools ? '完成' : '管理' }}</text>
					<image class="manage-icon" src="/static/Setting-tool.png"></image>
				</view>
			</view>

			<!-- 浏览模式：宫格 / 列表（同一份卡片，外层 class 决定布局）-->
			<view
				v-if="!isEditingTools && homeLayout !== 'minimal'"
				:class="['tools-wrap', homeLayout === 'list' ? 'tools-list' : 'tools-grid']"
			>
				<view
					class="tool-card"
					v-for="tool in getVisibleTools()"
					:key="tool.id"
					@click="handleToolClick(tool)"
					@longpress="startToolEditing(tool)"
				>
					<view class="tool-icon-container">
						<image class="tool-icon" :src="tool.icon"></image>
					</view>
					<!-- NEW 角标：挂到卡片右上角（定位父级是 .tool-card），不再贴着图标乱飘 -->
					<view class="new-badge" v-if="tool.showNew"><text class="new-badge-text">NEW</text></view>
					<view class="tool-info">
						<text class="tool-name">{{ tool.name }}</text>
						<text class="tool-desc">{{ tool.desc }}</text>
					</view>
					<!-- 列表模式右侧箭头（CSS 绘制，不使用字符以免 iOS 渲染成 emoji）-->
					<view class="tool-chevron"></view>

					<!-- 长按提示 -->
					<view class="longpress-hint" v-if="showLongPressHint">
						<text class="hint-text">长按进入编辑</text>
					</view>
				</view>
			</view>

			<!-- 浏览模式：极简（一级核心功能 + 二级收纳组）-->
			<view v-else-if="!isEditingTools" class="tools-wrap tools-minimal">
				<view class="tools-core-grid">
					<view
						class="tool-card core-card"
						v-for="tool in pinnedTools"
						:key="tool.id"
						@click="handleToolClick(tool)"
						@longpress="startToolEditing(tool)"
					>
						<view class="tool-icon-container core">
							<image class="tool-icon core" :src="tool.icon"></image>
						</view>
						<view class="new-badge core" v-if="tool.showNew"><text class="new-badge-text">NEW</text></view>
						<view class="tool-info core">
							<text class="tool-name core">{{ tool.name }}</text>
							<text class="tool-desc core">{{ tool.desc }}</text>
						</view>
					</view>
				</view>

				<view class="pinned-empty" v-if="pinnedEmpty">
					<text class="pinned-empty-text">还没有核心功能，进入「管理」把常用功能设为核心</text>
				</view>

				<!-- 二级收纳组（类似手机文件夹）-->
				<view class="nested-folder" v-if="nestedTools.length > 0">
					<view class="nested-head" @click="toggleMinimalExpand">
						<view class="nested-folder-ic"></view>
						<view class="nested-head-info">
							<text class="nested-head-title">更多功能</text>
							<text class="nested-head-sub">{{ nestedTools.length }} 个功能已收纳</text>
						</view>
						<view :class="['nested-chev', minimalExpanded ? 'is-up' : 'is-down']"></view>
					</view>

					<view class="nested-body" v-if="minimalExpanded">
						<view
							class="nested-item"
							v-for="tool in nestedTools"
							:key="tool.id"
							@click="handleToolClick(tool)"
						>
							<image class="nested-item-icon" :src="tool.icon"></image>
							<view class="nested-item-info">
								<text class="nested-item-name">{{ tool.name }}</text>
								<text class="nested-item-desc">{{ tool.desc }}</text>
							</view>
							<view class="tool-chevron"></view>
						</view>
					</view>
				</view>
			</view>

			<!-- 编辑模式下的工具箱 -->
			<view class="tools-grid editing" v-else>
				<!-- 编辑模式下的工具卡片 -->
				<view
					class="tool-card editing-card"
					v-for="(tool, index) in editingTools"
					:key="tool.id"
				>
					<view class="tool-icon-container editing">
						<image class="tool-icon" :src="tool.icon"></image>
					</view>
					<view class="new-badge" v-if="tool.showNew"><text class="new-badge-text">NEW</text></view>
					<view class="tool-info editing">
						<text class="tool-name">{{ tool.name }}</text>
						<text class="tool-desc">{{ tool.desc }}</text>

						<!-- 编辑模式下的开关 -->
						<view class="tool-edit-controls">
							<text class="visibility-label">{{ tool.visible ? '显示' : '隐藏' }}</text>
							<switch
								:checked="tool.visible"
								@change="toggleToolVisibility(index)"
								color="#4aabea"
								class="visibility-switch"
							/>
						</view>

						<!-- 极简模式：核心 / 收纳 切换 -->
						<view
							class="pin-btn"
							:class="{ 'is-pinned': tool.pinned === true }"
							@click.stop="toggleToolPinned(index)"
						>
							<text class="pin-text">{{ tool.pinned === true ? '核心' : '收纳' }}</text>
						</view>
					</view>

					<!-- 删除按钮（仅在编辑模式显示） -->
					<view
						class="delete-btn"
						@click.stop="deleteTool(index)"
						v-if="editingTools.length > 1"
					>
						<text class="delete-text">×</text>
					</view>

					<!-- 排序箭头按钮 -->
					<view class="sort-arrows">
						<!-- 上箭头 -->
						<view
							class="arrow-btn arrow-up"
							@click.stop="moveToolUp(index)"
							v-if="index > 0"
						>
							<image class="arrow-icon" src="/static/right.png" style="transform: rotate(-90deg);"></image>
						</view>

						<!-- 下箭头 -->
						<view
							class="arrow-btn arrow-down"
							@click.stop="moveToolDown(index)"
							v-if="index < editingTools.length - 1"
						>
							<image class="arrow-icon" src="/static/right.png" style="transform: rotate(90deg);"></image>
						</view>

						<!-- 左箭头 -->
						<view
							class="arrow-btn arrow-left"
							@click.stop="moveToolLeft(index)"
							v-if="index % 2 === 1"
						>
							<image class="arrow-icon" src="/static/right.png" style="transform: rotate(180deg);"></image>
						</view>

						<!-- 右箭头 -->
						<view
							class="arrow-btn arrow-right"
							@click.stop="moveToolRight(index)"
							v-if="index % 2 === 0 && index < editingTools.length - 1"
						>
							<image class="arrow-icon" src="/static/right.png"></image>
						</view>
					</view>
				</view>
			</view>

			<!-- 编辑模式控制栏 -->
			<view class="edit-controls-bar" v-if="isEditingTools">
				<view class="edit-info">
					<text class="info-text">点击箭头调整顺序，开关控制显示/隐藏，「核心 / 收纳」决定极简模式下的位置</text>
					<text class="info-text">当前显示 {{ getVisibleCount() }}/{{ editingTools.length }} 个功能</text>
				</view>

				<view class="edit-buttons">
					<button class="edit-btn reset" @click="resetToolsConfig">
						重置
					</button>
					<button class="edit-btn cancel" @click="cancelEditing">
						取消
					</button>
					<button class="edit-btn save" @click="saveToolsConfig">
						保存
					</button>
				</view>
			</view>
		</view>

		<!-- 更新数据按钮 -->
		<view class="update-section" id="update-section" :style="{ order: fixedOrder('update') }">

		  <button :class="['update-btn', highlightBtn ? 'highlight-flash' : '']" @click="downloadData"><image src="../../static/download.753e06.png" class="update-btn-img"></image>更新干员数据</button>
		</view>

		<!-- 数据状态 - 整合所有信息 -->
		<view class="data-status" v-if="mShow('status') && (dataStatusMessage || dataBoxCount > 0 || localUpdateTime || cloudUpdateTime || currentVersion)" :style="{ order: mOrder('status') }">
			<view class="data-status-main" v-if="dataStatusMessage">
				<view class="status-text" style="color: #333;">{{ dataStatusMessage }}</view>
				<view class="data-status-actions">
					<button v-if="dataStatusMessage && (dataStatusMessage.includes('失败') || dataStatusMessage.includes('错误'))"
							class="update-btn small" @click="downloadData">重试下载</button>
				</view>
			</view>

			<view class="data-details" v-if="localUpdateTime || cloudUpdateTime || currentVersion || dataBoxCount > 0">
				<text class="data-detail-item" v-if="localUpdateTime">本地上次更新: {{ localUpdateTime }}</text>
				<text class="data-detail-item" v-if="cloudUpdateTime">云端最新更新: {{ formatCloudTime(cloudUpdateTime) }}</text>
				<text class="data-detail-item" v-if="dataBoxCount > 0">当前数据: {{ dataBoxCount }} 个盒号</text>
				<text class="data-detail-item" v-if="currentVersion">数据版本: {{ currentVersion }}</text>
				<text class="data-detail-item" v-if="marketPriceUpdateTime">市价核对: {{ marketPriceUpdateTime }}</text>
				<text class="data-detail-item" v-if="latestVersion && latestVersion !== currentVersion">最新版本: {{ latestVersion }}</text>
			</view>
		</view>

		</view>
		<!-- /home-flow -->

		<view class="about-link-section">
			<!-- 底部版权 -->
			<view class="footer-section">
			    <text
			        class="copyright-text"
			        @click="handleCopyrightClick"
			    >{{ originalCopyrightTexts[0] }}</text>
			    <text
			        class="copyright-text"
			        @click="handleCopyrightClick"
			    >{{ originalCopyrightTexts[1] }}</text>
			</view>
		</view>
		<!-- 数据更新提示弹窗（居中，支持永久关闭） -->
		<view class="modal-mask update-modal-mask" v-if="showUpdateFoundModalFlag">
			<view class="update-found-modal" @click.stop>
				<view class="ufm-badge">NEW</view>
				<text class="ufm-title">发现数据更新</text>
				<text class="ufm-desc">检测到新版本干员数据，建议及时更新以获得完整查询体验</text>
				<view class="ufm-versions">
					<view class="ufm-ver-row">
						<text class="ufm-ver-label">本地版本</text>
						<text class="ufm-ver-value">{{ currentVersion || '未下载' }}</text>
					</view>
					<view class="ufm-ver-row">
						<text class="ufm-ver-label">最新版本</text>
						<text class="ufm-ver-value highlight">{{ latestVersion || '未知' }}</text>
					</view>
				</view>
				<button class="ufm-btn primary" @click="onUpdateModalConfirm">立即更新</button>
				<view class="ufm-btn-row">
					<button class="ufm-btn ghost" @click="onUpdateModalLater">稍后再说</button>
					<button class="ufm-btn mute" @click="onUpdateModalNever">不再提醒</button>
				</view>
			</view>
		</view>

		<!-- 服务端版本更新弹窗（有新版本才出现，强更时只有「立即更新」） -->
		<view class="modal-mask update-modal-mask" v-if="showAppVerModal">
			<view class="update-found-modal avm" @click.stop>
				<view class="ufm-badge">v{{ appVer.latest }}</view>
				<text class="ufm-title">发现新版本</text>
				<text class="ufm-desc" v-if="appVer.local">你当前是 {{ appVer.local }}，更新后体验更完整</text>
				<view class="avm-notes" v-if="appVer.notes && appVer.notes.length">
					<view class="avm-note" v-for="(n, i) in appVer.notes" :key="i">
						<text class="avm-dot">·</text>
						<text class="avm-note-text">{{ n }}</text>
					</view>
				</view>
				<text class="avm-force" v-if="appVer.force">本次为强制更新，需要更新后才能继续使用</text>
				<button class="ufm-btn primary" @click="onAppVerConfirm">立即更新</button>
				<view class="ufm-btn-row" v-if="!appVer.force">
					<button class="ufm-btn ghost" @click="onAppVerLater">稍后再说</button>
				</view>
			</view>
		</view>

		<!-- 调研问卷模态框 -->
		<!-- #ifndef MP-TOUTIAO -->
		<view class="modal-mask" v-if="showQuestionnaireModal" @click="closeQuestionnaireModal">
			<view class="modal-content questionnaire-modal" @click.stop>
				<view class="modal-header">
					<text class="modal-title">调研问卷</text>
					<text class="modal-close" @click="closeQuestionnaireModal">×</text>
				</view>
				<scroll-view class="modal-body" scroll-y>
					<view
						class="questionnaire-item"
						v-for="(item, index) in questionnaireList"
						:key="index"
						@click="goToQuestionnaireItem(item)"
					>
						<view class="questionnaire-info">
							<text class="questionnaire-title">{{ item.title }}</text>
							<view class="questionnaire-status" v-if="item.status !== undefined">
								<text v-if="item.status === 0" class="status-tag tag-paused">暂停回收</text>
								<text v-else-if="item.status === 1" class="status-tag tag-open">开放填写中</text>
								<text v-else-if="item.status === 2" class="status-tag tag-permanent">永久开放</text>
							</view>
							<text class="questionnaire-content" v-if="item.content">{{ item.content }}</text>
						</view>
						<view class="questionnaire-right">
							<image
								v-if="index === 0"
								class="questionnaire-new"
								src="/static/new.png"
								mode="aspectFit"
							></image>
							<image class="questionnaire-arrow" src="/static/right.png" mode="aspectFit"></image>
						</view>
					</view>
					<view class="empty-tip" v-if="questionnaireList.length === 0">
						<text>暂无调研问卷</text>
					</view>
				</scroll-view>
			</view>
		</view>
		<!-- #endif -->
	</view>

	<!-- #ifndef MP-WEIXIN -->
	<!-- 首页底部迷你音乐条：默认隐藏，需在「设置 → 塞壬唱片」里开启 -->
	<ak-music-bar v-if="musicBarOn" :theme="themeMode"></ak-music-bar>
	<!-- #endif -->
</template>


<script>
import errorLog from "@/utils/errorLog.js";
import { fetchSelfHosted } from "@/utils/knowCloudProxy.js";
import * as boxDataSync from "@/utils/boxDataSync.js";
import * as dataSources from "@/utils/dataSources.js";
import * as homeModules from "@/utils/homeModules.js";
import { fireMarketPriceUpdate } from "@/utils/notify.js";
import { parsePrefCode, applyPrefCode, codeHash } from "@/utils/prefBackup.js";
import { haptic } from "@/utils/haptic.js";
import { openLink } from "@/utils/openLink.js";
import { IS_DOUYIN } from "@/utils/platform.js";
import { fetchWeiboHome, matchPostForNotice, normalizeActivities, activityStateOf, activityDateText } from "@/utils/weiboHome.js";
import { buildNoticeHtml, noticePlainText, sanitizeNoticeForDouyin } from "@/utils/noticeHtml.js";
import { mergeGuessData, pruneStoredGuessData } from "@/utils/guessData.js";
import { onUpdateReady, applyUpdate, consumePrompt, checkUpdate } from "@/utils/mpUpdate.js";
import { checkAppVersion, alreadyPrompted, markPrompted } from "@/utils/appVersion.js";
// #ifndef MP-WEIXIN
// 音乐条只在 App / H5(PC 壳) 启用。小程序主包已经贴过体积上限，
// 这里连组件带 catalog.json 一起挡在编译产物之外。
import AkMusicBar from "@/components/ak-music-bar/ak-music-bar.vue";
// #endif

// 音乐条开关的存储键，与 utils/music.js 的 K_BAR 保持一致。
// 这里不 import music.js，是为了不在小程序包里带上 catalog.json。
const MUSIC_BAR_KEY = "ak_music_bar_enabled";

// 明日方舟官方旗舰店（首页「近期消息」点进去的目的地，小程序复制、App 直接开浏览器）
const SHOP_URL = "https://arknights.tmall.com/";

const getBaseUrl = () => {
  console.log( "当前是非 H5 环境，使用完整 URL");
  return "https://21680db9b1362913357c.myminapp.com/hserve/v2.2";
};
const getClientId = () => {
  const part1 = "21680db9";
  const part2 = "b1362913357c";
  const randomStr = "temp".slice(0, 0);
  return part1 + randomStr + part2;
};
const KNOW_CLOUD_CONFIG = {
  clientId: getClientId(),
  tableNames: {
    choearth_notice: "choearth_notice",
    more_notice: "more_notice",
    Version: "Version",
    AiToolsConfig: "AiToolsConfig",
    questionnaire: "questionnaire",
    // 活动横幅（知晓云 tableID，跨小程序活动位）
    // 直接用数字 tableID 作键：自建 API 与知晓云都认这个表名。
    // 用中文别名会导致自建 API 对未收录的表名返回 {"objects":[]}，
    // 而空数组会被回落层误判为「已命中」，从而不再向知晓云回落、拿到空数据。
    "224660": "224660"
  }
};
// 活动横幅归属的小程序（点击横幅的跳转目标，需在微信公众平台「可跳转小程序名单」中登记）
const ACTIVITY_BANNER_APPID = "wx01bb1ef166cd3f4e";

const DEFAULT_MORE_NOTICE = IS_DOUYIN
  ? "当前外号、英文名搜索及烫度标记、仅精一显示均为内测阶段，如有显示异常，可在「关于我们 → 问题反馈」提交反馈，感谢您的理解与支持！"
  : "当前外号、英文名搜索及烫度标记、仅精一显示均为内测阶段，如有显示异常，可在小程序首页->关于我们->问题反馈中提交问卷，也可以在右上角联系客服解决，感谢您的理解与支持！";


export default {
  components: {
    // #ifndef MP-WEIXIN
    AkMusicBar
    // #endif
  },
  data() {
    return {
      highlightBtn: false,
      // 首页底部音乐条是否显示（默认关，设置页里开）
      musicBarOn: false,
      // 状态栏高度
      statusBarHeight: 0,
      // 主题模式
      themeMode: "simple",
      // 默认简约风格，会在 onLoad 中被 loadThemeSetting 覆盖
      // 近期消息：最近一次上新 / 复刻（由 refreshRecentEvent 算好，只存几十字节）
      recentEvent: null,
      // 活动时间段（微博【活动时间】自动识别 + 后台人工配置），多条时上下滚动展示
      activityItems: [],
      noticeRotateMs: 4000,
      // 近期消息竖滑当前第几条（驱动卡片底部小圆点高亮；点圆点也改它切页）
      noticeIndex: 0,
      // 首页模块管理：隐藏 / 移位（设置页里改，这里只管读）
      homeModules: null,
      // 近期消息版式：merged = 并到 Banner 右侧；card = 独立横条
      recentStyle: "merged",
      noticeContent: "",
      // 公告内容
      noticeExpanded: false,
      // 公告文本是否展开
      noticeOverflow: false,
      // 公告是否溢出（超过3行）
      showNotice: true,
      // 是否显示公告栏
      noticeSectionExpanded: true,
      // 控制整个公告栏的展开/收起状态
      // 首页只显示「当前数据: N 个盒号」，不需要整份数据参与渲染。
      // 完整数据放在实例属性 this.characterData（非响应式），避免启动时
      // setData 一个 200KB+ 的深层数组——这是「渲染耗时」的大头。
      dataBoxCount: 0,
      dataStatusMessage: "",
      cloudUpdateTime: "",
      localUpdateTime: "",
      marketPriceUpdateTime: "",
      // 「显示市价」开关：打开它就该自动盯着市价，不能等用户手动点更新
      marketPriceOn: false,
      // 市价最近一次单独刷新的时间（版本没变、只有价格变动时更新）
      currentVersion: "",
      dataUrl: "",
      latestVersion: "",
      // 新增：存储最新的云端版本
      moreNoticeContent: "",
      // 从 more_notice 表获取的公告内容
      moreNoticeId: "",
      // 公告ID，用于跳转详情
      carouselImages: [],
      // 服务端存档的全部官博博文（近期消息卡「看详情」匹配博文 / 跳博文详情用）
      weiboAllPosts: [],
      // 轮播图图片列表
      // 首屏骨架开关：公告正文 / 首张 banner 还没真正画出来之前先占位。
      // 置位只在这里和 finishBannerLoading() 里发生，别在模板里算。
      bannerLoading: true,
      noticeLoading: true,
      noticeClosedUntilUpdate: false,
      // 是否在下次更新前保持关闭
      isRefreshing: false,
      // 工具箱管理相关数据
      toolsConfig: [],
      // 工具箱配置
      tempToolsConfig: [],
      // 临时工具箱配置（用于管理界面）
      // 新增编辑模式相关数据
      editingTools: [],
      // 编辑模式下的工具箱配置
      isEditingTools: false,
      // 是否处于编辑模式
      // 首页功能展示样式：grid 宫格 / list 列表 / minimal 极简（收纳）
      homeLayout: "grid",
      // 极简模式下二级收纳组是否展开
      minimalExpanded: false,
      // 活动横幅（知晓云 tableID 224660）
      activityBanner: null,
      showLongPressHint: false,
      // 是否显示长按提示
      // 长按计时器
      longPressTimer: null,
      isLongPressing: false,
      // 知晓云重试计数
      retryCount: 0,
      // 新增：是否有更新标志
      hasUpdate: false,
      updateNotifyEnabled: true,
      updateHintDismissed: false,
      showUpdateFoundModalFlag: false,
      // 服务端下发的「客户端版本更新」（和上面的「干员数据更新」是两件事）
      showAppVerModal: false,
      appVer: { local: "", latest: "", notes: [], force: false, releasedAt: "" },
      // 新增：自动更新设置
      autoUpdateEnabled: false,
      // 新增：自动更新配置
      autoUpdateConfig: {
        enabled: false,
        checkInterval: 24 * 60 * 60 * 1e3,
        // 24小时
        wifiOnly: true,
        autoDownload: false
      },
      lastAutoUpdateCheckTime: "",
      nextAutoUpdateTime: "",
      showAutoUpdateStatus: false,
      autoUpdateStatusMessage: "",
      autoUpdateStatusClass: "",
      showAutoUpdatePrompt: false,
      autoUpdatePromptMessage: "",
      isCheckingUpdate: false,
      // 调研问卷
      questionnaireList: [],
      showQuestionnaireModal: false,
      isDownloading: false,
      // 彩蛋相关数据
      easterEggs: [],
      // 您将在这里填写彩蛋数组
      showEasterEgg: false,
      // 是否显示彩蛋
      easterEggText: "",
      // 当前显示的彩蛋文本
      copyrightClickCount: 0,
      // 版权点击次数
      originalCopyrightTexts: [
        // 原始版权文本
        "方舟通行证谷子查询工具",
        "本工具为玩家自制，与官方无关"
      ]
    };
  },
  watch: {
    // 近期消息列表刷新后条目数可能变化：下标越界就回到第一条，避免圆点全灭
    homeNotices(list) {
      const len = (list && list.length) || 0;
      if (!len || this.noticeIndex >= len) this.noticeIndex = 0;
    }
  },
  // 页面生命周期 - 下拉刷新
  onPullDownRefresh() {
    this.handleRefresh();
  },
  onShow() {
      // 从设置页返回时同步首页展示样式
      this.loadHomeLayout();
      // 从「首页模块」设置回来后立即生效（隐藏 / 移位）
      this.reloadHomeModules();
      // 服务端有人工覆盖时才用它（默认关，失败静默）
      this.loadHomeNoticeOverride();
      this.refreshMusicBar();
      // 回到前台/从设置页回来：如果用户开着「显示市价」，立刻补一次市价探针
      this.loadMarketPriceFlag();
      this.startPriceTimer();
      this.syncMarketPrice();
      // 因为 navigateBack 无法使用 emit, 改用 storage 标志位方案
      if (uni.getStorageSync('needHighlight')) {
        uni.removeStorageSync('needHighlight');
        this.highlightBtn = true;
        setTimeout(() => { this.highlightBtn = false; }, 10000);
        this.$nextTick(() => {
          uni.createSelectorQuery().select('#update-section').boundingClientRect((rect) => {
            if (rect) {
              uni.pageScrollTo({ scrollTop: rect.top, duration: 300 });
            }
          }).exec();
        });
      }
    },
    onUnload() {
      // 只在页面销毁时停表：跳到别的页面（onHide）时 timer 继续跑，
      // 这样用户在列表页停留半小时也能拿到新价（下次进页面读 storage 就是新数据）。
      this.stopPriceTimer();
      if (this._bannerTimer) {
        clearTimeout(this._bannerTimer);
        this._bannerTimer = null;
      }
      // 页面卸载时不再需要手动注销匿名函数(UniApp 会自动清理)
    },
    onLoad() {
    const systemInfo = uni.getSystemInfoSync();
    this.statusBarHeight = systemInfo.statusBarHeight || 0;
    console.log( "首页加载，开始初始化数据...");
    if (!this.characterData) this.characterData = [];
    this.loadLocalData();
    // 首屏只做「必须马上看得见」的初始化（数据、主题、工具列表、布局），
    // 轮播/公告/活动位/更新检查这些推后到 onReady 之后执行。
    // 冷启动 1791ms 里有一截就是 onLoad 里这一串同步+发请求挤在首帧前。
    this.loadThemeSetting();
    uni.$on("themeChanged", (theme) => {
      this.themeMode = theme;
    });
    this.initEasterEggs();
    this.initDefaultToolsConfig();
    this.loadPrtsToolsConfig();
    this.loadHomeLayout();
    this.refreshMusicBar();
    const savedCount = uni.getStorageSync("copyrightClickCount");
    if (savedCount) {
      this.copyrightClickCount = savedCount;
    }
    const noticeClosed = uni.getStorageSync("noticeClosed");
    const noticeClosedUntilUpdate = uni.getStorageSync("noticeClosedUntilUpdate");
    if (noticeClosed) {
      this.showNotice = false;
    }
    if (noticeClosedUntilUpdate) {
      this.noticeClosedUntilUpdate = noticeClosedUntilUpdate;
    }
    const noticeExpandedState = uni.getStorageSync("noticeSectionExpanded");
    if (noticeExpandedState !== null && noticeExpandedState !== void 0) {
      this.noticeSectionExpanded = noticeExpandedState;
      if (this.noticeSectionExpanded) {
        this.$nextTick(() => {
          setTimeout(() => {
            this.checkNoticeOverflow();
          }, 500);
        });
      }
    }
    uni.showShareMenu && uni.showShareMenu({
      withShareTicket: true,
      menus: ["shareAppMessage", "shareTimeline"]
    });
    const hasShownHint = uni.getStorageSync("hasShownLongPressHint");
    if (!hasShownHint) {
      setTimeout(() => {
        this.showLongPressHint = true;
        setTimeout(() => {
          this.showLongPressHint = false;
          uni.setStorageSync("hasShownLongPressHint", true);
        }, 3e3);
      }, 2e3);
    }
    // #ifndef MP-WEIXIN
    // 剪贴板里如果躺着本应用的配置码，问一句要不要导入；不是本应用的码不会弹。
    // 小程序端默认关闭：一启动就读剪贴板，用户会以为是 bug（或怀疑在偷读），
    // 需要导入配置码时走「设置 → 个性化设置备份」手动导入即可。
    setTimeout(() => this.checkClipboardPrefCode(), 1200);
    // #endif
    // 开了「显示市价」的人，进首页就该自己去探一次价，而不是等用户找到「更新数据」按钮
    this.loadMarketPriceFlag();
    // 走普通节流（5 分钟）即可：onShow 已经探过一次，这里再 force 就是重复发包
    setTimeout(() => this.syncMarketPrice(), 3500);
  },
  // 分享给好友
  onShareAppMessage() {
    return {
      title: "方舟通行证谷子查询工具",
      path: "/pages/index/index",
      imageUrl: ""
    };
  },
  // 分享到朋友圈
  onShareTimeline() {
    return {
      title: "方舟通行证谷子查询工具",
      imageUrl: ""
    };
  },
  onReady() {
    // 首帧已经出来了，这些「晚 100ms 也不影响第一眼」的活统一放到这里，
    // 别和首屏渲染抢同一帧：轮播、公告、活动位、更新检查。
    //
    // 分批发：原来 7 个请求在同一个 tick 全出去，叠加 onLoad 里的增量探针，
    // 瞬间就顶到小程序 wx.request 的并发上限（10），超出的会被排队 ——
    // 排队时间也算在 we分析 的「请求处理耗时」里，指标就是这么被自己拖高的。
    // 现在按「首屏可见 → 次要 → 检查类」三批错开，瞬时并发不超过 3。
    setTimeout(() => {
      this.fetchCarouselImages();
      this.fetchNotice();

      setTimeout(() => {
        this.fetchMoreNotice();
        this.fetchActivityBanner();
      }, 350);

      setTimeout(() => {
        this.loadAutoUpdateSetting();
        this.initMpUpdate();
        this.checkAppVerUpdate();
      }, 700);
    }, 120);
    this.$nextTick(() => {
      setTimeout(() => {
        this.checkNoticeOverflow();
      }, 500);
    });
  },
  computed: {
    // 顶部让出状态栏 + 自定义导航；底部音乐条出现时补一段内边距，别把最后一张卡片压住
    containerStyle() {
      const style = { paddingTop: (this.statusBarHeight + 44) + 'px' };
      if (this.musicBarOn) {
        try {
          style.paddingBottom = uni.upx2px(150) + 'px';
        } catch (e) {
          style.paddingBottom = '75px';
        }
      }
      return style;
    },
    // 公告原文可能是 HTML 富文本：转成 rich-text 可渲染的安全 HTML
    noticeHtml() {
      return buildNoticeHtml(this.noticeContent || "");
    },
    // 滚动公告条配色随主题切换（简约/界园=信息蓝，工业浅色=纸面，工业深色=石墨）
    noticeBarTheme() {
      if (this.themeMode === 'ark') {
        return { bg: '#232628', color: '#ecebe6', more: '#5fb6ef' };
      }
      if (this.themeMode === 'ak') {
        return { bg: '#f1f1ef', color: '#3f4245', more: '#4aabea' };
      }
      return { bg: '#e8f4ff', color: '#409EFF', more: '#409EFF' };
    },
    // 近期消息卡的两种行：知晓云活动（原本独立的横幅） + 上新/复刻倒计时
    homeNotices() {
      const list = [];
      const act = IS_DOUYIN ? null : this.activityBanner;
      if (act && act.text) {
        list.push({
          key: "act",
          badge: "活动",
          badgeClass: "rc-badge-act",
          title: act.text,
          sub: "",
          cta: "去看看",
          action: "activity",
          top: false,
          phase: "banner",
          _days: 0
        });
      }
      // 活动时间段：进行中 / 未开始 / 结束不超过 7 天的才进信息栏（超过 7 天自动下架，博文保留）
      const acts = IS_DOUYIN ? [] : (this.activityItems || []);
      const nowMs = Date.now();
      for (let ai = 0; ai < acts.length; ai++) {
        const a = acts[ai];
        // 没有活动时间段的上新 / 置顶类博文：显示发布日期与「已发布 N 天」，30 天内的都展示
        if (a.kind === "news") {
          const parts = String(a.startDate || "").split("-").map((x) => Number(x));
          let nDate = "";
          let nDays = 0;
          if (parts.length === 3 && parts[0]) {
            const pub = new Date(parts[0], parts[1] - 1, parts[2]);
            pub.setHours(0, 0, 0, 0);
            const today0 = new Date(nowMs);
            today0.setHours(0, 0, 0, 0);
            nDays = Math.round((today0.getTime() - pub.getTime()) / 86400000);
            nDate = parts[1] + "月" + parts[2] + "日";
          }
          if (a.startDate && nDays > 30) continue;
          const nTop = !!a.top || a.badge === "置顶";
          list.push({
            key: "act-" + a.id,
            top: nTop,
            phase: "news",
            _days: 0,
            badge: a.badge || (nTop ? "置顶" : "上新"),
            badgeClass: nTop ? "rc-badge-act" : "rc-badge-new",
            title: a.title,
            date: nDate,
            dateKey: a.startDate,
            delta: nDays <= 0 ? "今天" : "已发布 " + nDays + " 天",
            delta2: "",
            sub: a.desc || "",
            cta: "看详情",
            action: a.mid ? "weibo" : (a.link ? "link" : "calendar"),
            mid: a.mid || "",
            url: a.link || a.url || ""
          });
          continue;
        }
        const st = activityStateOf(a, nowMs);
        if (!st || !st.visible) continue;
        let delta = "";
        let delta2 = "";
        if (st.status === "upcoming") {
          delta = "还有 " + Math.max(0, st.daysToStart) + " 天开始";
        } else if (st.status === "ended") {
          delta = st.daysSinceEnd <= 0 ? "今天结束" : "已结束 " + st.daysSinceEnd + " 天";
        } else if (st.startedToday) {
          delta = "今天开始";
          delta2 = st.endsToday ? "今天结束" : "距结束 " + Math.max(0, st.daysToEnd) + " 天";
        } else {
          delta = "已开始 " + Math.max(1, st.daysSinceStart) + " 天";
          delta2 = st.endsToday ? "今天结束" : "距结束 " + Math.max(0, st.daysToEnd) + " 天";
        }
        let action = "calendar";
        let mid = "";
        let url = "";
        if (a.mid) { action = "weibo"; mid = a.mid; }
        else if (!IS_DOUYIN && a.link) { action = "link"; url = a.link; }
        else if (!IS_DOUYIN && a.url) { action = "link"; url = a.url; }
        // 标签优先用博文自己的原始标记（与官博消息列表一致）：置顶 > 上新 > 进行状态
        const nTop = !!a.top || a.badge === "置顶";
        const nNew = !nTop && (!!a.isNew || a.badge === "上新");
        list.push({
          key: "act-" + a.id,
          top: nTop,
          // 排序分档（与 buildActivities 一致）：置顶 > 临近开始 > 刚开始不久(≤7天) > 开始已久 > news > 已结束
          phase: st.status === "ended" ? "ended" : (st.status === "upcoming" ? "upcoming" : (st.daysSinceStart <= 7 ? "fresh" : "ongoing")),
          _days: st.status === "ended" ? st.daysSinceEnd : (st.status === "upcoming" ? st.daysToStart : st.daysSinceStart),
          badge: nTop ? "置顶" : (nNew ? "上新" : (st.status === "ended" ? "已结束" : (st.status === "upcoming" ? "即将开始" : "进行中"))),
          badgeClass: nTop ? "rc-badge-act" : (nNew ? "rc-badge-new" : ((st.status === "ongoing" || st.status === "upcoming") ? "rc-badge-act" : "rc-badge-rep")),
          title: a.title,
          date: activityDateText(a),
          dateKey: a.startDate,
          delta,
          delta2,
          past: st.status === "ended",
          hot: st.status === "ongoing" && st.daysToEnd <= 3,
          sub: a.desc || "",
          cta: (mid || url) ? "看详情" : "看其他活动",
          action,
          mid,
          url
        });
      }
      const ev = this.recentEvent;
      if (ev) {
        const wbPost = ev && this.weiboAllPosts && this.weiboAllPosts.length
          ? matchPostForNotice(this.weiboAllPosts, { mid: ev.mid || "", title: ev.title, dateKey: ev.dateKey || "", url: ev.url || "" })
          : null;
        // 后台标记为「首页近期消息」的博文会带 mid：即使博文列表还没拉回来也直接算可跳详情
        const wbMid = wbPost ? wbPost.mid : (ev.mid || "");
        list.push({
          key: "evt",
          top: false,
          phase: "news",
          _days: 0,
          badge: ev.badge || (ev.kind === "replicate" ? "复刻" : "上新"),
          badgeClass: ev.kind === "replicate" ? "rc-badge-rep" : (ev.kind === "manual" ? "rc-badge-act" : "rc-badge-new"),
          title: ev.title,
          date: ev.dateText,
          delta: ev.deltaText,
          // 已经过去的事件用橙色标出来：原来和未来事件同一个颜色，
          // 「已过去 9 天」在一堆卡片里根本看不出是过期消息
          past: Number(ev.diff) < 0,
          hot: Math.abs(Number(ev.diff) || 0) <= 3,
          sub: ev.sub || "",
          // 「看详情」优先跳到服务端采集到的官博博文详情（都采集好了当然得用上）：
          //   · 消息与某条博文对得上（mid / 链接 / 同一天 / 标题关键词）→ 站内博文详情页
          //   · 否则人工消息配了 url → 直接开外链（原逻辑）
          //   · 都没有 → 走日历把近期上新 / 复刻一次性排开
          cta: wbMid || (!IS_DOUYIN && ev.url && String(ev.url).indexOf("http") === 0) ? "看详情" : "看其他活动",
          action: wbMid ? "weibo" : (!IS_DOUYIN && ev.url && String(ev.url).indexOf("http") === 0 ? "link" : "calendar"),
          mid: wbMid,
          url: ev.url || ""
        });
      }
      // 统一排序（服务端 /api/app/home-notice 已按同一规则排好，这里兜底旧缓存 / 人工项）：
      //   置顶 > 临近开始（越近越前）> 刚开始不久（≤7 天，刚开的在前）> 开始已久 > 上新 news > 已结束（刚结束在前）
      const phaseRank = { banner: 1, upcoming: 2, fresh: 3, ongoing: 4, news: 5, ended: 6 };
      // 带原下标排序：小程序老 JS 引擎的 sort 不保证稳定，同档 news 要靠原顺序兜底
      return list
        .map((n, i) => ({ n, i }))
        .sort((x, y) => {
          const a = x.n, b = y.n;
          if (!!a.top !== !!b.top) return a.top ? -1 : 1;
          const pa = phaseRank[a.phase] || 5;
          const pb = phaseRank[b.phase] || 5;
          if (pa !== pb) return pa - pb;
          if (pa === 6 || (pa >= 2 && pa <= 4)) return ((Number(a._days) || 0) - (Number(b._days) || 0)) || (x.i - y.i);
          return x.i - y.i;
        })
        .map((x) => x.n);
    },
    // 极简模式一级菜单：被设为核心（钉住）的可见工具
    pinnedTools() {
      return this.getVisibleTools().filter((t) => t.pinned === true);
    },
    // 极简模式二级收纳：未设为核心的可见工具
    nestedTools() {
      return this.getVisibleTools().filter((t) => t.pinned !== true);
    },
    // 极简模式下一级菜单是否为空（全部被收纳）
    pinnedEmpty() {
      return this.pinnedTools.length === 0;
    }
  },
  methods: {
    /**
     * 刷新底部音乐条的显示状态。
     * 放在 onShow 里调用，所以「设置页打开开关 → 返回首页」会立刻出现/消失。
     */
    refreshMusicBar() {
      // #ifndef MP-WEIXIN
      try {
        const v = uni.getStorageSync(MUSIC_BAR_KEY);
        // '1' 来自手机端设置页；'true' 来自 Windows 原生设置页（走 ToggleChanged 桥）
        this.musicBarOn = v === "1" || v === 1 || v === true || v === "true";
      } catch (e) {
        this.musicBarOn = false;
      }
      // #endif
    },
    /** 小程序：监听新版本，下载完成后提示重启（其它平台空操作） */
    initMpUpdate() {
      onUpdateReady(() => {
        if (!consumePrompt()) return;
        uni.showModal({
          title: "发现新版本",
          content: "新版本已下载完成，重启小程序后生效。现在就重启吗？",
          confirmText: "立即重启",
          cancelText: "稍后",
          success: (res) => {
            if (res.confirm) applyUpdate();
          }
        });
      });
    },

    /**
     * 服务端驱动的版本检查（小程序 / App 通用）。
     * 与 initMpUpdate 分工：
     *   initMpUpdate —— 微信自己发现新版本、下完之后问「要不要重启」；
     *   这里        —— 服务端告诉我们「有新版本、更新了什么、是否强制」。
     * 两条链路互不替代：微信没放量时，这里能提前告诉用户去重启/等审核。
     */
    async checkAppVerUpdate(force) {
      try {
        const r = await checkAppVersion({ force: !!force });
        if (!r || !r.hasUpdate) return;
        if (r.force) {
          // 强制更新不受 24 小时节流限制：低版本用户每次进来都该被拦一次
        } else if (alreadyPrompted(r.latest)) {
          return;
        }
        this.appVer = {
          local: r.local || "",
          latest: r.latest,
          notes: r.notes || [],
          force: !!r.force,
          releasedAt: r.releasedAt || ""
        };
        this.showAppVerModal = true;
      } catch (e) {
        this.logError(e);
      }
    },
    async onAppVerConfirm() {
      const v = (this.appVer && this.appVer.latest) || "";
      try { markPrompted(v); } catch (e) {}
      this.showAppVerModal = false;

      // #ifdef MP-WEIXIN
      // 小程序：能拿到 ready 就重启，拿不到说明微信还没下完 / 还没放量
      try {
        const ready = await checkUpdate(1500);
        if (ready) {
          applyUpdate();
          return;
        }
      } catch (e) {
        this.logError(e);
      }
      uni.showModal({
        title: "新版本准备中",
        content: "微信正在后台下载新版本，或新版本刚发布还没放量。可以先用着，之后重新打开小程序会自动生效。",
        showCancel: false,
        confirmText: "知道了"
      });
      // #endif

      // #ifndef MP-WEIXIN
      // App / H5：安装包得自己去「设置 → 版本更新」下
      uni.showModal({
        title: v ? "有新版本 v" + v : "有新版本",
        content: "请到「设置 → 版本更新」下载并安装最新版本。",
        confirmText: "去设置",
        cancelText: "稍后",
        success: (r) => {
          if (r.confirm) uni.navigateTo({ url: "/packageA/Setting/Setting" });
        }
      });
      // #endif
    },
    onAppVerLater() {
      if (this.appVer && this.appVer.force) return;
      try { markPrompted(this.appVer && this.appVer.latest); } catch (e) {}
      this.showAppVerModal = false;
    },

    logError(e, ctx) {
				try {
					errorLog.logError(e, ctx);
				} catch (logErr) {
					console.error('[logError] storage failed:', logErr);
				}
			},
    // 跳转到功能搜索页面
    goToFuncSearch() {
      uni.navigateTo({
        url: "/pages/func_search/func_search"
      });
    },
    // 跳转到终末地（AE 分包首页）
    goToArknightsEnds() {
      uni.reLaunch({
        url: "/package_ArknightEnds/index/index"
      });
    },
    // 跳转到搜索页面
    goToSearch() {
      uni.navigateTo({
        url: "/pages/Search/Search"
      });
    },
    // 加载主题设置
    loadThemeSetting() {
      try {
        const themeMode = uni.getStorageSync("themeMode");
        if (themeMode && (themeMode === "simple" || themeMode === "ak" || themeMode === "ark" || themeMode === "jieyuan" || themeMode === "liquid" || themeMode === "liquidDark")) {
          this.themeMode = themeMode;
        } else {
          this.themeMode = "simple";
        }
        const now = /* @__PURE__ */ new Date();
        const month = now.getMonth() + 1;
        const day = now.getDate();
        const year = now.getFullYear();
        if (month === 4 && day === 1) {
          const aprilFoolsTriggered = uni.getStorageSync("aprilFoolsTriggered");
          const triggeredDate = aprilFoolsTriggered ? aprilFoolsTriggered.date : null;
          const today = `${year}-04-01`;
          if (triggeredDate !== today) {
            this.themeMode = "jieyuan";
            uni.showToast({
              title: "博士，愚人节快乐~",
              icon: "error"
            });
            uni.setStorageSync("aprilFoolsTriggered", { date: today, triggered: true });
          }
        }
        console.log( "加载主题设置:", this.themeMode);
      } catch (e) {
      	this.logError(e);
        console.error( "加载主题设置失败:", e);
        this.themeMode = "simple";
      }
    },
    // 知晓云 API 请求封装 - 使用ClientID认证
    async knowCloudRequest(tableName, options = {}, retryCount = 0) {
      // 优先走自建 API，失败则回落知晓云
      try {
        const sh = await fetchSelfHosted(tableName, options);
        if (sh) return sh;
      } catch (e) {
        // 忽略，继续走知晓云
      }
      if (retryCount > 1) {
        console.error( "知晓云请求重试次数过多");
        throw new Error("知晓云请求重试次数过多");
      }
      try {
        const tableNameKey = KNOW_CLOUD_CONFIG.tableNames[tableName];
        if (!tableNameKey) {
          throw new Error(`未找到表 ${tableName} 的配置`);
        }
        const baseUrl = getBaseUrl();
        const defaultOptions = {
          url: `${baseUrl}/table/${tableNameKey}/record/`,
          method: "GET",
          header: {
            "X-Hydrogen-Client-ID": KNOW_CLOUD_CONFIG.clientId,
            "Content-Type": "application/json"
          },
          timeout: 15e3
        };
        const finalOptions = { ...defaultOptions, ...options };
        if (options.data) {
          const params = [];
          Object.keys(options.data).forEach((key) => {
            params.push(`${encodeURIComponent(key)}=${encodeURIComponent(options.data[key])}`);
          });
          finalOptions.url = `${defaultOptions.url}?${params.join("&")}`;
        }
        console.log( "发送知晓云请求:", finalOptions.url);
        const res = await uni.request(finalOptions);
        console.log( "知晓云响应状态:", res.statusCode);
        if (res.statusCode === 200) {
          return res.data;
        } else {
          console.error( "知晓云请求错误:", res.statusCode, res.data);
          throw new Error(`请求失败: ${res.statusCode}`);
        }
      } catch (error) {
      	this.logError(error);
        console.error( `知晓云请求失败 (${tableName}):`, error);
        // 只重试 1 次：原来 3 次重试意味着一次失败要打 4 个包，
        // 全部计入「网络请求异常率」，是这项指标恶化最直接的原因之一。
        if (retryCount < 1) {
          console.log( `第${retryCount + 1}次重试...`);
          return await this.knowCloudRequest(tableName, options, retryCount + 1);
        }
        throw error;
      }
    },
    // 切换工具箱管理/编辑状态
    toggleToolManagement() {
      if (this.isEditingTools) {
        this.saveToolsConfig();
      } else {
        this.startEditingMode();
      }
    },
    // 从知晓云获取 PRTS 工具配置（Enabled 字段）
    // ★ 仅微信小程序使用：Android / Windows（H5 壳）不走云控
    async fetchPrtsToolsConfig() {
      // #ifdef MP-WEIXIN
      try {
        let res;
        const sh_AiToolsConfig = await fetchSelfHosted("AiToolsConfig", { data: { limit: 1 } });
        if (sh_AiToolsConfig) {
          res = { statusCode: 200, data: sh_AiToolsConfig };
        } else {
        res = await uni.request({
          url: `${getBaseUrl()}/table/AiToolsConfig/record/?limit=1`,
          method: "GET",
          header: {
            "X-Hydrogen-Client-ID": KNOW_CLOUD_CONFIG.clientId,
            "Content-Type": "application/json"
          },
          timeout: 1e4
        });
        }
        if (res.statusCode === 200 && res.data && res.data.objects && res.data.objects.length > 0) {
          const config = res.data.objects[0];
          return config.Enabled === true;
        }
        return false;
      } catch (error) {
      	this.logError(error);
        console.error( "获取 PRTS 工具配置失败", error);
        return false;
      }
      // #endif
      // #ifndef MP-WEIXIN
      // App / Windows（H5 壳）不云控，入口常开
      return true;
      // #endif
    },
    // 根据云端配置更新工具箱中对应的卡片
    // ★ 平台差异（2026-10-27）：
    //   微信小程序：保留云控，AiToolsConfig.Enabled 决定「PRTS帮查」还是元宝降级入口
    //   Android / Windows（H5 壳）：不云控，入口常开
    async loadPrtsToolsConfig() {
      let enabled = true;
      // #ifdef MP-WEIXIN
      enabled = await this.fetchPrtsToolsConfig();
      // #endif
      this.applyPrtsToolEntry(enabled);
    },
    // 把开关结果落成工具箱卡片（纯本地渲染，无网络）
    applyPrtsToolEntry(enabled) {
      // #ifdef MP-TOUTIAO
      // 抖音小程序不支持 PRTS帮查 / 前往元宝小程序帮查，确保该入口不留在工具箱
      if (this.toolsConfig.some((item) => item.id === "questionnaire")) {
        this.toolsConfig = this.toolsConfig.filter((item) => item.id !== "questionnaire");
      }
      return;
      // #endif
      const index = this.toolsConfig.findIndex((item) => item.id === "questionnaire");
      if (index !== -1) {
        const tool = this.toolsConfig[index];
        if (enabled) {
          tool.name = "PRTS帮查";
          tool.icon = "/static/prtssearch-icon.png";
          tool.desc = "PRTS辅助一键帮查";
          tool.url = "/packageA/PRTS_Search/PRTS_Search?from=index";
          tool.specialAction = "";
        } else {
          tool.name = "前往元宝小程序帮查>";
          tool.desc = "元宝小程序提供服务，仅供娱乐，精度较低、无法联系上下文，慎用！！";
          tool.icon = "/static/search-icon.png";
          tool.url = "";
          tool.specialAction = "gotoaitools";
        }
      }
      this.toolsConfig = [...this.toolsConfig];
    },
    // 获取调研问卷列表
    async fetchQuestionnaireList() {
      try {
        const tableName = KNOW_CLOUD_CONFIG.tableNames.questionnaire;
        let res;
        const sh_questionnaire = await fetchSelfHosted(tableName, { data: { limit: 50 } });
        if (sh_questionnaire) {
          res = { statusCode: 200, data: sh_questionnaire };
        } else {
        res = await uni.request({
          url: `${getBaseUrl()}/table/${tableName}/record/?limit=50`,
          method: "GET",
          header: {
            "X-Hydrogen-Client-ID": KNOW_CLOUD_CONFIG.clientId,
            "Content-Type": "application/json"
          }
        });
        }
        if (res.data.objects && res.data.objects.length > 0) {
          const sorted = res.data.objects.sort((a, b) => (b.created_at || 0) - (a.created_at || 0));
          return sorted;
        }
        return [];
      } catch (error) {
      	this.logError(error);
        console.error( "获取调研问卷列表失败", error);
        return [];
      }
    },
    // 加载调研问卷数据并弹出模态框
    async gotoquestionnaire() {
      if (this.questionnaireList.length === 0) {
        this.questionnaireList = await this.fetchQuestionnaireList();
      }
      this.showQuestionnaireModal = true;
    },
    // 关闭调研问卷模态框
    closeQuestionnaireModal() {
      this.showQuestionnaireModal = false;
    },
    // 跳转到指定问卷小程序
    goToQuestionnaireItem(item) {
      if (IS_DOUYIN) {
        this.closeQuestionnaireModal();
        uni.showToast({ title: "该功能暂不支持", icon: "none" });
        return;
      }
      if (!item.appId || !item.path) {
        uni.showToast({ title: "问卷路径信息不完整", icon: "none" });
        return;
      }
      this.closeQuestionnaireModal();
      uni.openEmbeddedMiniProgram({
        appId: item.appId,
        path: item.path
      });
    },
    // 下拉刷新处理函数
    handleRefresh() {
      if (this.isRefreshing) {
        return;
      }
      this.isRefreshing = true;
      console.log( "开始下拉刷新");
      uni.showLoading({
        title: "刷新中..."
      });
      this._manualNoticeAt = 0;
      Promise.all([
        this.fetchNotice(),
        this.fetchMoreNotice(),
        this.fetchCarouselImages(),
        this.loadHomeNoticeOverride(),
        this.checkForDataUpdates(true, false),
        this.loadPrtsToolsConfig()
      ]).then(() => {
        uni.showToast({
          title: "刷新成功",
          icon: "success",
          duration: 1500
        });
      }).catch((err) => {
        console.error( "刷新失败:", err);
        uni.showToast({
          title: "刷新失败",
          icon: "none",
          duration: 2e3
        });
      }).finally(() => {
        uni.stopPullDownRefresh();
        uni.hideLoading();
        this.isRefreshing = false;
      });
    },
    // 切换整个公告栏的展开/收起状态
    toggleNoticeSection() {
      this.noticeSectionExpanded = !this.noticeSectionExpanded;
      uni.setStorageSync("noticeSectionExpanded", this.noticeSectionExpanded);
      if (this.noticeSectionExpanded) {
        this.$nextTick(() => {
          setTimeout(() => {
            this.checkNoticeOverflow();
          }, 300);
        });
      }
    },
    // 关闭公告栏
    closeNotice() {
      console.log( "关闭按钮被点击");
      uni.showModal({
        title: "关闭公告",
        content: "是否在公告下次更新前保持关闭？",
        confirmText: "本次关闭",
        cancelText: "保持关闭",
        success: (res) => {
          console.log( "用户选择:", res.confirm ? "仅本次关闭" : "保持关闭");
          if (res.confirm) {
            this.noticeClosedUntilUpdate = true;
            uni.setStorageSync("noticeClosedUntilUpdate", true);
            this.showNotice = false;
            uni.setStorageSync("noticeClosed", true);
            console.log( "公告已关闭，仅本次");
          } else if (res.cancel) {
            this.showNotice = false;
            uni.setStorageSync("noticeClosed", true);
            console.log( "公告已关闭，直到下次更新");
          }
        },
        fail: (err) => {
          console.error( "显示确认对话框失败:", err);
          this.showNotice = false;
          uni.setStorageSync("noticeClosed", true);
        }
      });
    },
    // 检查公告内容是否溢出（超过3行）
    checkNoticeOverflow() {
      const query = uni.createSelectorQuery().in(this);
      // 量内部 rich-text 的完整高度（外层 .notice-text 折叠后会被 max-height 截断）
      query.select(".notice-rich").boundingClientRect((data) => {
        if (data) {
          // 28rpx 字号 × 1.6 行高 × 3 行（换算成 px，适配不同屏宽）
          let lh = 22.4;
          try { lh = uni.upx2px(28) * 1.6; } catch (e) {}
          const maxHeight = lh * 3 + 2;
          this.noticeOverflow = data.height > maxHeight;
          console.log( "公告高度:", data.height, "阈值:", maxHeight, "需要折叠:", this.noticeOverflow);
          if (!this.noticeOverflow) {
            this.noticeExpanded = true;
          }
        }
      }).exec();
    },
    // 切换公告文本展开状态
    toggleNoticeExpand() {
      this.noticeExpanded = !this.noticeExpanded;
    },
    // 获取轮播图数据：优先服务端存档（微博采集），超时/报错/空数据再回退原链路
    // （知晓云 choearth_notice 表，由同步脚本定期从微博写入）
    async fetchCarouselImages() {
      // ① 服务端存档优先（轮播 + 博文独立）：主图采集失败时，官博消息照样要用
      try {
        const wb = await fetchWeiboHome();
        if (wb) {
          this.weiboAllPosts = wb.posts || [];
          if (Array.isArray(wb.activities) && wb.activities.length) this.activityItems = normalizeActivities(wb.activities);
        }
        if (wb && wb.carousel && wb.carousel.length) {
          this.carouselImages = wb.carousel.map((item) => ({
            imageUrl: item.imageUrl || "",
            linkUrl: item.linkUrl || wb.profile || "",
            title: item.title || "",
            id: item.id || "",
            localSrc: ""
          }));
          this.localizeCarouselImages();
          this.armBannerFallback();
          return;
        }
      } catch (e) { /* 服务端不可用：走下面的回退链路 */ }
      // ② 回退：直链微博 getFocusPic（H5 / App 网络可达时；小程序域名白名单通常拦掉，失败即下一步）
      try {
        const direct = await new Promise((resolve) => {
          uni.request({
            url: "https://weibo.com/ajax/profile/getFocusPic?uid=6441489862",
            method: "GET",
            timeout: 2500,
            success: (r) => resolve(r && r.data ? r.data : null),
            fail: () => resolve(null)
          });
        });
        const pics = direct && direct.data && (direct.data.pics || direct.data.list);
        if (Array.isArray(pics) && pics.length) {
          const images = pics.slice(0, 10).map((pic, i) => {
            const pid = pic.pid || pic.mid || ("idx" + i);
            const raw = pic.url || (pic.large && pic.large.url) || "";
            const imageUrl = raw ? raw.replace(/\/(thumb\d+|orj\d+|mw\d+|small|bmiddle)\//, "/large/") : (pid ? "https://wx1.sinaimg.cn/large/" + pid + ".jpg" : "");
            return { imageUrl, linkUrl: "https://weibo.com/u/6441489862", title: pic.title || "", id: "wb-" + pid, localSrc: "" };
          }).filter((x) => x.imageUrl);
          if (images.length) {
            this.carouselImages = images;
            this.localizeCarouselImages();
            this.armBannerFallback();
            return;
          }
        }
      } catch (e) { /* 直链不可用，继续走知晓云 */ }
      // ③ 兜底：知晓云 choearth_notice（原逻辑，同步脚本定期从微博写入）
      try {
        const res = await this.knowCloudRequest("choearth_notice", {
          data: { limit: 10, offset: 0 }
        });
        console.log( "轮播图API响应:", res);
        if (res && res.objects && res.objects.length > 0) {
          const images = res.objects.filter((item) => item.imageurl).map((item) => ({
            imageUrl: item.imageurl || "",
            linkUrl: item.linkUrl || "",
            title: item.title || "",
            id: item.id || "",
            localSrc: ""
          }));
          console.log( "轮播图数据:", images);
          this.carouselImages = [...images];
          this.localizeCarouselImages();
          // 数据到了 ≠ 图出来了：骨架继续盖着，等首图 @load 再撤。
          // 真机弱网下图片可能迟迟不来，3.5s 兜底强制撤，不能让用户一直看灰条。
          this.armBannerFallback();
        } else {
          console.log( "未找到轮播图数据");
          this.finishBannerLoading();
        }
      } catch (error) {
      	this.logError(error);
        console.error( "获取轮播图数据失败:", error);
        this.carouselImages = [];
        this.finishBannerLoading();
      }
    },
    // ===== 微博博文相关 =====
    // 站内「博文详情」页：服务端采集的正文/配图都在里面，可复制链接/跳微博
    openWeiboPostDetail(mid) {
      const id = String(mid || "");
      if (!id) return;
      uni.navigateTo({
        url: "/packageA/weibo-detail/weibo-detail?mid=" + encodeURIComponent(id),
        fail: () => uni.showToast({ title: "博文详情打开失败，请稍后再试", icon: "none" })
      });
    },
    // 首图渲染出来 → 撤掉骨架（只认第一张：后面的图晚到不影响首屏）
    onCarouselImageLoad(index) {
      if (Number(index) === 0) this.finishBannerLoading();
    },
    // 兜底：图片加载事件可能永远不来（CDN 挂 / 被防盗链），3.5 秒后强制撤骨架
    armBannerFallback() {
      if (this._bannerTimer) clearTimeout(this._bannerTimer);
      this._bannerTimer = setTimeout(() => { this.finishBannerLoading(); }, 3500);
    },
    finishBannerLoading() {
      if (this._bannerTimer) {
        clearTimeout(this._bannerTimer);
        this._bannerTimer = null;
      }
      if (this.bannerLoading) this.bannerLoading = false;
    },
    // 轮播图本地化（App 端）
    // 背景：新浪图床（wx*.sinaimg.cn）按 Referer 防盗链 ——
    //       小程序里 Referer 是 servicewechat.com，能过；
    //       安卓 App 的页面跑在 file:// 下，Referer 变成 file://，被判为盗链直接 403，
    //       图片就一直是白的（小程序与 H5 不受影响）。
    //       iOS 的 WKWebView 同样从 file:// 加载页面，所以这里不区分平台，App 端一律处理。
    // 做法：交给 uni.getImageInfo 让原生层去下载（原生请求不带 Referer），
    //       拿到本地路径后用它渲染；失败则保持原地址，与改动前行为一致。
    localizeCarouselImages() {
      // #ifdef APP-PLUS
      this.carouselImages.forEach((item, index) => {
        if (!item || !item.imageUrl || item.localSrc) return;
        uni.getImageInfo({
          src: item.imageUrl,
          success: (res) => {
            const path = res && res.path;
            if (!path) return;
            const next = this.carouselImages.slice();
            next[index] = Object.assign({}, next[index], { localSrc: path });
            this.carouselImages = next;
          },
          fail: (err) => {
            console.warn("[轮播图] 本地化失败，回退原始地址", err);
          }
        });
      });
      // #endif
    },
    // ========== 活动横幅（知晓云 tableID 224660）==========
    // 字段：enable 开关（false = 彻底隐藏，默认隐藏）、text 文案、page 跳转路径
    // 该记录归属另一小程序（wx01bb1ef166cd3f4e），点击走跨小程序跳转
    async fetchActivityBanner() {
      // 抖音端合规：活动横幅会跳转其它小程序/复制活动文案，直接不展示
      if (IS_DOUYIN) {
        this.activityBanner = null;
        return;
      }
      try {
        const res = await this.knowCloudRequest("224660", {
          data: { limit: 10, offset: 0 }
        });
        const list = res && Array.isArray(res.objects) ? res.objects : [];
        const hit = list.filter((o) => o && o.enable === true && o.text)[0];
        if (!hit) {
          this.activityBanner = null;
          console.log("[活动横幅] 当前无启用中的横幅");
          return;
        }
        this.activityBanner = {
          id: hit.id || hit._id || "",
          text: String(hit.text || ""),
          page: String(hit.page || ""),
          appid: ACTIVITY_BANNER_APPID,
          updatedAt: hit.updated_at || 0
        };
        console.log("[活动横幅] 命中:", this.activityBanner.text);
      } catch (error) {
        this.logError(error);
        console.error("[活动横幅] 获取失败:", error);
        this.activityBanner = null;
      }
    },
    // 点击活动横幅：优先跨小程序跳转，未登记可跳转名单时降级为复制文案
    onActivityBannerClick() {
      if (IS_DOUYIN) return;
      const banner = this.activityBanner;
      if (!banner) return;
      if (!banner.page) {
        uni.showToast({ title: "活动详情即将开放", icon: "none" });
        return;
      }
      // #ifdef MP-WEIXIN
      uni.navigateToMiniProgram({
        appId: banner.appid,
        path: banner.page,
        fail: (err) => {
          console.warn("[活动横幅] 跨小程序跳转失败:", err);
          this.copyActivityBannerText(banner);
        }
      });
      // #endif
      // #ifndef MP-WEIXIN
      this.copyActivityBannerText(banner);
      // #endif
    },
    // 跳转不可用时的降级：复制活动文案
    copyActivityBannerText(banner) {
      uni.setClipboardData({
        data: banner.text,
        success: () => {
          uni.showToast({ title: "活动文案已复制", icon: "none", duration: 2200 });
        },
        fail: () => {
          uni.showToast({ title: "暂时无法打开活动，请稍后再试", icon: "none", duration: 2200 });
        }
      });
    },
    // 轮播图点击：配了 linkUrl 就走链接；没配的（官方主图）落到旗舰店，
    // 因为状态卡上的「去旗舰店」已经撤了，主图是现在唯一的逛店入口。
    onCarouselItemClick(item) {
      // 抖音端：轮播图不跳外链/不进店
      if (IS_DOUYIN) return;
      const url = item && item.linkUrl;
      if (!url) {
        this.onRecentEventClick();
        return;
      }
      openLink(url);
    },
    gotoWebPrtsTools() {
    },
    // 跳转至PRTS工具小程序
    gotoaitools() {
      if (IS_DOUYIN) return;
      uni.openEmbeddedMiniProgram({
        appId: "wxd5201eb08d2fa15c",
        path: "pages/agentChat/index?showAuthDirectly=1&agentId=0aRyBMBEs8rL"
      });
    },
    // 获取更多公告内容 - 修复版
    async fetchMoreNotice() {
      try {
        console.log( "开始获取更多公告...");
        let res;
        const sh_more_notice = await fetchSelfHosted("more_notice", { data: { limit: 1, offset: 0, order_by: "-created_at" } });
        if (sh_more_notice) {
          res = { statusCode: 200, data: sh_more_notice };
        } else {
        res = await uni.request({
          url: "https://21680db9b1362913357c.myminapp.com/hserve/v2.2/table/more_notice/record/?limit=1&offset=0&order_by=-created_at",
          method: "GET",
          header: {
            "X-Hydrogen-Client-ID": "21680db9b1362913357c",
            "Content-Type": "application/json"
          },
          timeout: 1e4
        });
        }
        console.log( "获取更多公告响应:", res);
        if (res.statusCode === 200 && res.data && res.data.objects && res.data.objects.length > 0) {
          const noticeData = res.data.objects[0];
          this.moreNoticeContent = sanitizeNoticeForDouyin(noticeData.content || "");
          this.moreNoticeId = noticeData.id || "";
          console.log( "获取更多公告成功:", this.moreNoticeContent);
          this.updateScrollNotice();
        } else {
          console.log( "未找到公告数据或数据格式不正确");
          this.moreNoticeContent = DEFAULT_MORE_NOTICE;
          this.moreNoticeId = "";
        }
      } catch (error) {
      	this.logError(error);
        console.error( "获取更多公告失败:", error);
        this.moreNoticeContent = DEFAULT_MORE_NOTICE;
        this.moreNoticeId = "";
      }
    },
    // 跳转到更多公告页面
    gotoMoreNotice() {
      if (this.moreNoticeId) {
        uni.navigateTo({
          url: `/packageA/more-notice/more-notice?id=${this.moreNoticeId}`
        });
      } else {
        uni.navigateTo({
          url: "/packageA/more-notice/more-notice"
        });
      }
    },
    // 获取公告内容 - 修复版
    async fetchNotice() {
      try {
        console.log( "开始获取公告内容...");
        let res;
        const sh_Version = await fetchSelfHosted("Version", { data: { limit: 1, offset: 0 } });
        if (sh_Version) {
          res = { statusCode: 200, data: sh_Version };
        } else {
        res = await uni.request({
          url: "https://21680db9b1362913357c.myminapp.com/hserve/v2.2/table/Version/record/?limit=1&offset=0",
          method: "GET",
          header: {
            "X-Hydrogen-Client-ID": "21680db9b1362913357c",
            "Content-Type": "application/json"
          },
          timeout: 1e4
        });
        }
        console.log( "公告API响应:", res);
        if (res.statusCode === 200 && res.data && res.data.objects && res.data.objects.length > 0) {
          const versionData = res.data.objects[0];
          const newNoticeContent = versionData.notice || "";
          if (this.noticeClosedUntilUpdate && this.noticeContent !== newNoticeContent) {
            this.noticeClosedUntilUpdate = false;
            this.showNotice = true;
            uni.removeStorageSync("noticeClosedUntilUpdate");
            uni.removeStorageSync("noticeClosed");
          }
          this.noticeContent = sanitizeNoticeForDouyin(newNoticeContent);
          console.log( "获取公告成功:", this.noticeContent);
          this.$nextTick(() => {
            setTimeout(() => {
              this.checkNoticeOverflow();
            }, 300);
          });
        } else {
          console.error( "获取公告失败: 数据格式不正确");
        }
      } catch (error) {
      	this.logError(error);
        console.error( "获取公告失败:", error);
      } finally {
        // 无论成功失败都要收骨架：失败了没有公告，留着灰条反而像卡住
        this.noticeLoading = false;
      }
    },
    // 更新滚动公告栏内容
    updateScrollNotice() {
      if (this.moreNoticeContent) {
        console.log( "滚动公告栏内容已更新:", this.moreNoticeContent);
      }
    },
    navigateTo(url) {
      uni.navigateTo({
        url
      });
    },
    // 格式化云端时间 - 修改：支持时间戳转换
    formatCloudTime(time) {
      if (!time)
        return "";
      try {
        let date;
        if ((typeof time === "number" || /^\d+$/.test(time)) && (time.toString().length === 10 || time.toString().length === 13)) {
          const timestamp = parseInt(time);
          date = timestamp.toString().length === 10 ? new Date(timestamp * 1e3) : new Date(timestamp);
        } else {
          date = new Date(time);
        }
        if (isNaN(date.getTime())) {
          console.warn( "无效的时间格式:", time);
          return "未知时间";
        }
        return `${date.getFullYear()}-${(date.getMonth() + 1).toString().padStart(2, "0")}-${date.getDate().toString().padStart(2, "0")} ${date.getHours().toString().padStart(2, "0")}:${date.getMinutes().toString().padStart(2, "0")}`;
      } catch (e) {
      	this.logError(e);
        console.error( "格式化云端时间失败:", e, "原始时间:", time);
        return typeof time === "string" ? time : "时间格式错误";
      }
    },
    // 加载本地数据
    async loadLocalData() {
      try {
        const data = uni.getStorageSync("arknightsData");
        const githubData = uni.getStorageSync("githubCharacters");
        const currentData = uni.getStorageSync("currentData");
        const localUpdateTime = uni.getStorageSync("localUpdateTime");
        const cloudUpdateTime = uni.getStorageSync("cloudUpdateTime");
        const marketPriceUpdateTime = uni.getStorageSync("marketPriceUpdateTime");
        const version = uni.getStorageSync("dataVersion");
        const currentVersion = uni.getStorageSync("currentDataVersion");
        const url = uni.getStorageSync("dataUrl");
        const enableGuessData = uni.getStorageSync("enableGuessData");
        // 正式数据上线后，清掉本地重复的预测盒号，避免同号盒被合并两次
        pruneStoredGuessData();
        const guessData = uni.getStorageSync("guessData");
        let allData = [];
        if (data && Array.isArray(data) && data.length > 0) {
          allData = [...data];
        } else if (currentData && Array.isArray(currentData) && currentData.length > 0) {
          allData = [...currentData];
        } else if (githubData && Array.isArray(githubData) && githubData.length > 0) {
          allData = [...githubData];
        }
        if (enableGuessData === "true" && guessData && Array.isArray(guessData) && guessData.length > 0) {
          const mergedGuess = mergeGuessData(allData, guessData);
          allData = mergedGuess.data;
        }
        if (allData.length > 0) {
          this.characterData = allData;
          this.refreshRecentEvent();
          this.dataBoxCount = allData.length;
          this.localUpdateTime = localUpdateTime || "";
          this.cloudUpdateTime = cloudUpdateTime || "";
          this.marketPriceUpdateTime = marketPriceUpdateTime || "";
          this.currentVersion = currentVersion || version || "";
          this.dataUrl = dataSources.normalizeUrl(url || "");
          if (!this.dataStatusMessage) {
            this.dataStatusMessage = "数据已加载";
          }
          this.checkForDataUpdates(false, false);
        } else {
          this.dataStatusMessage = "正在获取数据信息...";
          setTimeout(() => {
            this.checkForDataUpdates(false, false);
          }, 2e3);
        }
      } catch (e) {
      	this.logError(e);
        console.error( "加载本地数据失败:", e);
        this.dataStatusMessage = "加载本地数据失败，正在尝试获取最新数据...";
        setTimeout(() => {
          this.checkForDataUpdates(false, false);
        }, 2e3);
      }
    },
    // 从知晓云获取数据URL和版本信息
    async getDataUrlFromMinapp() {
      try {
        const res = await this.knowCloudRequest("Version");
        console.log( "知晓云版本信息响应:", res);
        if (res && res.objects && res.objects.length > 0) {
          const versionData = res.objects[0];
          console.log( "版本数据:", versionData);
          let cloudUpdateTime = versionData.updated_at || versionData.created_at || "";
          return {
            url: versionData.url || "",
            version: versionData.version || versionData.Version || "",
            cloudUpdateTime
          };
        } else {
          console.error( "知晓云返回数据格式不正确:", res);
          throw new Error("未找到版本数据或数据格式不正确");
        }
      } catch (error) {
      	this.logError(error);
        console.error( "从知晓云获取URL失败:", error);
        throw error;
      }
    },
    async update() {
      uni.showToast({
        title: "敬请期待...",
        icon: "error"
      });
    },
    // ===================== 自动更新相关方法 =====================
    // 加载自动更新设置
    loadAutoUpdateSetting() {
      try {
        // 数据更新提示开关：默认开启；老用户无记录时也视为开启
        const notifyRaw = uni.getStorageSync("updateNotifyEnabled");
        this.updateNotifyEnabled = notifyRaw === "" || notifyRaw === null || notifyRaw === undefined
          ? true
          : !!notifyRaw;
        const autoUpdateSetting = uni.getStorageSync("autoUpdateSetting");
        console.log( "Index页面加载自动更新设置:", autoUpdateSetting, "更新提示:", this.updateNotifyEnabled);
        if (autoUpdateSetting) {
          this.autoUpdateEnabled = autoUpdateSetting.enabled || false;
          this.autoUpdateConfig = autoUpdateSetting;
          this.lastAutoUpdateCheckTime = autoUpdateSetting.lastCheckTime || "";
          this.showAutoUpdateStatus = this.autoUpdateEnabled;
          if (this.autoUpdateEnabled) {
            this.autoUpdateStatusMessage = "自动更新已开启";
            this.autoUpdateStatusClass = "status-success";
            this.calculateNextUpdateTime();
            console.log( "Index页面: 自动更新已开启");
            setTimeout(() => {
              this.checkAndPerformAutoUpdate();
            }, 3e3);
          } else {
            this.autoUpdateStatusMessage = "自动更新已关闭";
            this.autoUpdateStatusClass = "status-error";
            console.log( "Index页面: 自动更新已关闭");
          }
        } else {
          console.log( "Index页面: 未找到自动更新设置");
          this.autoUpdateEnabled = false;
          this.autoUpdateStatusMessage = "自动更新未配置";
        }
      } catch (e) {
      	this.logError(e);
        console.error( "Index页面加载自动更新设置失败:", e);
        this.autoUpdateEnabled = false;
      }
    },
    // 计算下次检查时间
    calculateNextUpdateTime() {
      if (!this.lastAutoUpdateCheckTime) {
        this.nextAutoUpdateTime = "待检查";
        return;
      }
      try {
        const lastCheck = new Date(this.lastAutoUpdateCheckTime).getTime();
        const nextCheck = lastCheck + this.autoUpdateConfig.checkInterval;
        const now = (/* @__PURE__ */ new Date()).getTime();
        if (now >= nextCheck) {
          this.nextAutoUpdateTime = "立即";
        } else {
          const diff = nextCheck - now;
          const hours = Math.floor(diff / (1e3 * 60 * 60));
          const minutes = Math.floor(diff % (1e3 * 60 * 60) / (1e3 * 60));
          if (hours > 0) {
            this.nextAutoUpdateTime = `${hours}小时${minutes}分钟后`;
          } else {
            this.nextAutoUpdateTime = `${minutes}分钟后`;
          }
        }
      } catch (e) {
      	this.logError(e);
        console.error( "计算下次检查时间失败:", e);
        this.nextAutoUpdateTime = "未知";
      }
    },
    // 检查并执行自动更新
    async checkAndPerformAutoUpdate() {
      try {
        const order = this.getDataSourceOrder();
        if (order[0] === 'local' || order[0] === 'custom') {
          console.log( '首选数据源为本地/自定义，跳过自动更新检查');
          return;
        }
        const autoUpdateSetting = uni.getStorageSync("autoUpdateSetting");
        const enabled = (autoUpdateSetting == null ? void 0 : autoUpdateSetting.enabled) || false;
        if (!enabled) {
          return;
        }
        // 只要不是本地/自定义数据，都允许自动更新。
        // 旧代码写的是「只认 domestic」，可 storage 里多半存着 knowCloud，
        // 结果自动更新永远不会执行 —— 这也是「数据更新了收不到」的原因之一。
        const dsNow = uni.getStorageSync("dataSource");
        if (dsNow === "local" || dsNow === "custom") {
          console.log("当前使用本地/自定义数据，跳过自动更新");
          return;
        }
        const lastCheckTime = autoUpdateSetting.lastCheckTime;
        const now = (/* @__PURE__ */ new Date()).getTime();
        let shouldCheckNow = true;
        if (lastCheckTime) {
          const lastCheck = new Date(lastCheckTime).getTime();
          const timeDiff = now - lastCheck;
          const checkInterval = autoUpdateSetting.checkInterval || 24 * 60 * 60 * 1e3;
          shouldCheckNow = timeDiff >= checkInterval;
        }
        if (shouldCheckNow) {
          console.log( "执行自动更新检查");
          const networkType = await this.getNetworkType();
          const isWifi = networkType === "wifi";
          if (autoUpdateSetting.wifiOnly && !isWifi) {
            console.log( "当前为移动网络，跳过自动更新检查");
            autoUpdateSetting.lastCheckTime = (/* @__PURE__ */ new Date()).toISOString();
            uni.setStorageSync("autoUpdateSetting", autoUpdateSetting);
            this.lastAutoUpdateCheckTime = this.formatLocalTime(/* @__PURE__ */ new Date());
            this.autoUpdateStatusMessage = "当前为移动网络，跳过检查";
            this.autoUpdateStatusClass = "status-warning";
            this.calculateNextUpdateTime();
            return;
          }
          await this.checkForDataUpdates(true, true);
        }
      } catch (e) {
      	this.logError(e);
        console.error( "检查自动更新失败:", e);
      }
    },
    // 获取网络类型
    getNetworkType() {
      return new Promise((resolve, reject) => {
        uni.getNetworkType({
          success: (res) => {
            resolve(res.networkType);
          },
          fail: (err) => {
            console.error( "获取网络类型失败:", err);
            resolve("unknown");
          }
        });
      });
    },
    // 当前是否处在「本地 / 自定义数据」模式（远程源一律不联网）
    isOfflineSource() {
      try {
        const ds = uni.getStorageSync("dataSource");
        return ds === "local" || ds === "custom";
      } catch (e) {
        return false;
      }
    },
    // 知晓云版本信息只用来展示版本号/公告，更新判定完全不依赖它。
    // 以前这里是 await，一旦知晓云超时/401，整个检查函数直接进 catch，
    // 后面的下载尝试全部跳过 —— 表现就是「怎么点都不更新」。
    refreshVersionInfo() {
      if (this._verInfoAt && Date.now() - this._verInfoAt < 10 * 60 * 1000) return;
      this._verInfoAt = Date.now();
      this.getDataUrlFromMinapp()
        .then((v) => {
          if (!v) return;
          if (v.version) this.latestVersion = v.version;
          if (v.cloudUpdateTime) this.cloudUpdateTime = this.formatCloudTime(v.cloudUpdateTime);
          // 知晓云表里的 url 可能还指向已废弃的镜像仓，纠正后再存，
          // 免得 box_info / card_share 这些页面读到死链。
          const fixed = dataSources.normalizeUrl(v.url);
          if (fixed) this.dataUrl = fixed;
        })
        .catch((e) => {
          console.log("[版本信息] 知晓云不可用（不影响数据更新）:", e && e.message);
        });
    },
    /**
     * 多源指纹探测：不读版本号，直接问每个源「你的文件变了没」。
     *   GitHub / jsDelivr / GitCode → HEAD 拿 ETag（几百字节）
     *   自建接口 → manifest?light=1
     * 自动匹配开启时并发探全部源，关闭时只探到第一个有更新的为止。
     * @returns {Promise<{hasUpdate:boolean, picked:object|null, probeMap:object, state:object, sources:Array}>}
     */
    async probeDataSources(opts) {
      opts = opts || {};
      const alwaysProbeAll = dataSources.isAutoPick();
      // 调用方刚刚走过增量通道（applyIncremental → manifest?light=1）且失败了，
      // 这时再去探一次自建接口只会重复一次失败（还会计入请求错误率）。
      // 所以把 api 从本轮探测里剔掉，只探文件源。
      let sources = this.buildSourceList(this.getDataSourceOrder());
      if (opts.skipApi) sources = sources.filter((s) => s.id !== "api");
      // 非 dev 通道：判定只认自建接口。
      // github / cdn 的 ETag 只描述「这个源自己的文件版本」，不是跨源可比的内容指纹；
      // 下载走哪条通道就只有那条通道的记账会写（见 handleDownloadSuccess），
      // 其余源的记账永远是空 —— 让它们参与判定就是「没新版本也弹、更新完还弹」。
      // 顺带也省掉两个在国内常常根本连不通的 HEAD 请求。
      else if (!dataSources.isDevChannel()) sources = sources.filter((s) => s.id === "api");
      const state = dataSources.readState();
      const probeMap = {};
      const ordered = [];

      // ── 自建接口短路 ────────────────────────────────────────────────────
      // pages.dev 这个域在微信 request 合法域名里，且服务端做了边缘缓存，
      // 一次 manifest?light=1 只要 200 字节、十几毫秒。它给出的版本号本身就是
      // 整仓指纹，比再跑去 HEAD github/jsdelivr 更准。
      // 老做法是三个源一起探：那两个域一旦没进白名单就直接 600002，
      // 请求根本没发出去也算一次失败 —— we 分析里 3.88% 主要就是它俩。
      // 所以：自建接口可用且版本没变 → 本轮就此结束，不再碰文件源。
      if (!opts.skipApi && !dataSources.isDevChannel()) {
        const apiSrc = sources.find((s) => s.id === "api");
        if (apiSrc) {
          const r = await dataSources.probeSource(apiSrc, state);
          probeMap[apiSrc.id] = r;
          // 本地还没同步过任何指纹（st.etags.api 为空）时 r.changed 必为 true，
          // 不会误短路，会正常走下面的全量探测。
          if (r.ok && !r.changed) {
            return {
              hasUpdate: false,
              picked: null,
              candidates: [],
              probeMap: probeMap,
              state: state,
              sources: sources,
              shortCircuit: true,
              apiOk: true
            };
          }
        }
      }

      if (alwaysProbeAll) {
        const rs = await dataSources.probeAll(sources.map((s) => s.id), state, 3);
        for (const r of rs) probeMap[r.id] = r;
        for (const s of sources) ordered.push(s);
      } else {
        // 关掉自动匹配：严格按用户顺序，遇到第一个「有更新且可用」的就停
        for (const s of sources) {
          const r = await dataSources.probeSource(s, state);
          probeMap[s.id] = r;
          ordered.push(s);
          if (r.ok && (r.changed || !state.stamp)) break;
        }
      }

      // 候选：可用 + 与自己上次记录的指纹不同（本地还没同步过数据时全都算候选）
      // 双保险：非 dev 通道下只有自建接口的 version 是跨源可比的整仓指纹，
      // 文件源的 changed 一律不采信（它们的记账见上一段注释）。
      const authoritative = !dataSources.isDevChannel();
      const candidates = ordered.filter((s) => {
        const p = probeMap[s.id];
        if (!p || !p.ok) return false;
        if (authoritative && s.id !== "api") return false;
        if (!state.stamp) return true;
        return p.changed;
      });
      const apiProbe = probeMap["api"];

      return {
        hasUpdate: candidates.length > 0,
        picked: candidates[0] || null,
        candidates: candidates,
        probeMap: probeMap,
        state: state,
        sources: sources,
        // 自建接口这一轮到底通没通：不通时「没有候选」是查不出来，不是真的最新
        apiOk: apiProbe ? !!apiProbe.ok : false
      };
    },
    // 检查数据更新
    async checkForDataUpdates(forceCheck = false, isAutoUpdate = false) {
      console.log("检查数据更新，强制检查:", forceCheck, "自动更新:", isAutoUpdate);
      if (this.isOfflineSource()) {
        console.log("当前为本地/自定义数据，跳过版本检查更新");
        this.hasUpdate = false;
        if (isAutoUpdate) {
          this.autoUpdateStatusMessage = "当前使用本地/自定义数据，已跳过检查更新";
          this.autoUpdateStatusClass = "status-info";
        }
        return;
      }
      // 静默检查（进首页 / 切回前台）节流 5 分钟：HEAD 虽小，但没必要来回打
      if (!forceCheck && !isAutoUpdate && this._silentProbeAt && Date.now() - this._silentProbeAt < 5 * 60 * 1000) {
        return;
      }
      this._silentProbeAt = Date.now();

      if (isAutoUpdate) {
        this.isCheckingUpdate = true;
        this.autoUpdateStatusMessage = "正在检查更新...";
        this.autoUpdateStatusClass = "status-loading";
      }
      try {
        // 版本号/公告只是展示用，失败不影响下面任何一步
        this.refreshVersionInfo();

        // ① 自建接口的增量通道优先（有变化时只传差异记录，最省流量）
        //    开发版通道开启时跳过：自建接口是 main 的镜像，比 dev 旧，
        //    先走它会把「dev 才有的改动」判成「已经最新」。
        const applied = dataSources.isDevChannel() ? false : await this.applyIncremental();
        if (applied) {
          this.hasUpdate = false;
          if (isAutoUpdate) {
            const autoUpdateSetting = uni.getStorageSync("autoUpdateSetting") || {};
            autoUpdateSetting.lastCheckTime = new Date().toISOString();
            uni.setStorageSync("autoUpdateSetting", autoUpdateSetting);
            this.lastAutoUpdateCheckTime = this.formatLocalTime(new Date());
            this.calculateNextUpdateTime();
            this.autoUpdateStatusMessage = "数据已更新";
            this.autoUpdateStatusClass = "status-success";
          }
          return;
        }

        // ② 多源指纹探测。
        //    非 dev 通道只探自建接口（它是唯一权威判据）；dev 通道跳过 api，
        //    否则 api 这个 main 镜像会把「dev 才有的改动」判成「已经最新」。
        const probe = await this.probeDataSources({ skipApi: dataSources.isDevChannel() });
        this.lastProbe = probe;
        this.hasUpdate = !!probe.hasUpdate;

        if (isAutoUpdate) {
          const autoUpdateSetting = uni.getStorageSync("autoUpdateSetting") || {};
          autoUpdateSetting.lastCheckTime = new Date().toISOString();
          uni.setStorageSync("autoUpdateSetting", autoUpdateSetting);
          this.lastAutoUpdateCheckTime = this.formatLocalTime(new Date());
          this.calculateNextUpdateTime();

          if (probe.hasUpdate) {
            const networkType = await this.getNetworkType();
            const isWifi = networkType === "wifi";
            if (autoUpdateSetting.autoDownload || isWifi) {
              this.autoUpdateStatusMessage = "发现更新，正在自动下载...";
              this.autoUpdateStatusClass = "status-loading";
              await this.performAutoUpdate(probe);
            } else {
              this.showAutoUpdatePrompt = true;
              this.autoUpdatePromptMessage = "检测到新版本数据，当前为移动网络，是否立即下载更新？";
              this.autoUpdateStatusMessage = "发现更新，等待用户确认";
              this.autoUpdateStatusClass = "status-warning";
            }
          } else {
            this.autoUpdateStatusMessage = "数据已是最新版本";
            this.autoUpdateStatusClass = "status-success";
          }
          return;
        }

        if (probe.hasUpdate) {
          this.updateHintDismissed = false;
          const srcName = probe.picked ? probe.picked.name : "";
          this.dataStatusMessage = `发现新数据${srcName ? "（" + srcName + "）" : ""}，请点击"更新干员数据"获取`;
          if (this.updateNotifyEnabled) {
            this.showUpdateFoundModal(this.latestVersion || "new", forceCheck);
          }
        } else if (probe.apiOk === false && !dataSources.isDevChannel()) {
          // 自建接口这一轮没通：没有候选 ≠ 已经最新，别谎报
          this.dataStatusMessage = "暂时无法检查更新";
          if (forceCheck) {
            uni.showToast({ title: "暂时无法检查更新，请稍后再试", icon: "none", duration: 2e3 });
          }
        } else {
          this.dataStatusMessage = "当前已是最新版本";
          if (forceCheck) {
            uni.showToast({ title: "当前已是最新版本", icon: "success", duration: 2e3 });
          }
        }
      } catch (error) {
        this.logError(error);
        console.error("检查数据更新失败:", error);
        if (isAutoUpdate) {
          this.autoUpdateStatusMessage = "检查更新失败";
          this.autoUpdateStatusClass = "status-error";
        } else if (forceCheck) {
          uni.showToast({ title: "检查更新失败，请重试", icon: "none" });
        }
      } finally {
        if (isAutoUpdate) {
          this.isCheckingUpdate = false;
          if (!this.autoUpdateStatusMessage.includes("发现更新")) {
            setTimeout(() => {
              this.autoUpdateStatusMessage = "";
            }, 3e3);
          }
        }
      }
    },
    // 发现更新弹窗：同一版本每天最多弹一次；强制检查时总是弹
    showUpdateFoundModal(version, forceCheck = false) {
      try {
        const key = `updatePromptDate_${version || "unknown"}`;
        const today = new Date().toDateString();
        const lastShown = uni.getStorageSync(key);
        if (!forceCheck && lastShown === today) return;
        uni.setStorageSync(key, today);
        this.showUpdateFoundModalFlag = true;
      } catch (e) {
        this.logError(e);
      }
    },
    onUpdateModalConfirm() {
      this.showUpdateFoundModalFlag = false;
      this.downloadData();
    },
    onUpdateModalLater() {
      this.showUpdateFoundModalFlag = false;
      this.dataStatusMessage = '已跳过更新，可点击"更新干员数据"获取最新数据';
    },
    // 永久关闭更新提示（可在设置中重新打开）
    onUpdateModalNever() {
      this.showUpdateFoundModalFlag = false;
      this.updateNotifyEnabled = false;
      try {
        uni.setStorageSync('updateNotifyEnabled', false);
      } catch (e) {
        this.logError(e);
      }
      uni.showToast({ title: '已关闭更新提示，可在设置中重新开启', icon: 'none', duration: 2500 });
    },
    dismissUpdateHint() {
      this.updateHintDismissed = true;
      this.hasUpdate = false;
      this.showUpdateFoundModalFlag = false;
    },
    // 检查版本更新
    async checkVersionUpdate(cloudVersion) {
      try {
        const localVersion = uni.getStorageSync("dataVersion") || "";
        console.log( "版本检查:", {
          localVersion,
          cloudVersion,
          areEqual: localVersion === cloudVersion
        });
        if (localVersion && cloudVersion) {
          return localVersion !== cloudVersion;
        }
        if (!localVersion && cloudVersion) {
          return true;
        }
        const localData = uni.getStorageSync("arknightsData");
        if (!localData || localData.length === 0) {
          return true;
        }
        return false;
      } catch (e) {
      	this.logError(e);
        console.error( "检查版本更新失败:", e);
        return false;
      }
    },
    // 执行自动更新
    async performAutoUpdate(probe) {
      try {
        await this.downloadData({ prefer: probe && probe.picked });
        this.autoUpdateStatusMessage = "数据更新成功";
        this.autoUpdateStatusClass = "status-success";
        setTimeout(() => {
          this.autoUpdateStatusMessage = "";
        }, 3e3);
      } catch (error) {
      	this.logError(error);
        console.error( "执行自动更新失败:", error);
        this.autoUpdateStatusMessage = "自动更新失败";
        this.autoUpdateStatusClass = "status-error";
      }
    },
    // 手动检查更新
    manualCheckUpdate() {
      if (this.isCheckingUpdate || this.isDownloading) {
        uni.showToast({
          title: "正在处理中，请稍候",
          icon: "none"
        });
        return;
      }
      this.checkForDataUpdates(true, false);
    },
    // 取消自动更新
    cancelAutoUpdate() {
      this.showAutoUpdatePrompt = false;
      this.autoUpdatePromptMessage = "";
      this.autoUpdateStatusMessage = "更新已取消";
      this.autoUpdateStatusClass = "status-error";
      setTimeout(() => {
        this.autoUpdateStatusMessage = "";
      }, 3e3);
    },
    // 确认自动更新
    confirmAutoUpdate() {
      this.showAutoUpdatePrompt = false;
      this.performAutoUpdate(this.lastProbe);
    },
    // 格式化本地时间
    formatLocalTime(date) {
      if (!date)
        return "";
      try {
        const d = date instanceof Date ? date : new Date(date);
        if (isNaN(d.getTime())) {
          return "无效时间";
        }
        return `${d.getFullYear()}-${(d.getMonth() + 1).toString().padStart(2, "0")}-${d.getDate().toString().padStart(2, "0")} ${d.getHours().toString().padStart(2, "0")}:${d.getMinutes().toString().padStart(2, "0")}`;
      } catch (e) {
      	this.logError(e);
        console.error( "格式化本地时间失败:", e);
        return "时间格式错误";
      }
    },
    // 清理自动更新定时器
    cleanupAutoUpdateTimer() {
      if (this.autoUpdateTimer) {
        clearInterval(this.autoUpdateTimer);
        this.autoUpdateTimer = null;
      }
    },
    // 下载数据 - 多源降级策略
    // 顺序：自建接口增量 → 上次探测选中的源 → 用户/内置顺序逐个降级
    async downloadData(opts) {
      if (this.isDownloading) return;
      if (this.isOfflineSource()) {
        console.log('[下载数据] 当前数据源为本地/自定义，跳过联网下载');
        const ds = uni.getStorageSync('dataSource');
        this.dataStatusMessage = '当前使用' + (ds === 'custom' ? '自定义' : '本地') + '数据，已跳过联网下载';
        this.loadLocalData();
        return;
      }
      this.isDownloading = true;
      this.dataStatusMessage = "正在下载干员数据...";
      // 版本号只用于展示，不阻塞下载
      this.refreshVersionInfo();

      // ① 自建接口增量：拿得到就直接用，省掉整包
      //    开发版通道开启时不走这一步，否则永远拿不到 dev 分支的新数据
      const _skipInc = dataSources.isDevChannel();
      try {
        const _inc = _skipInc ? null : await boxDataSync.ensure({ force: true });
        if (_inc && _inc.data && _inc.data.length && (_inc.changed || !this.characterData || !this.characterData.length)) {
          console.log('[增量更新] ' + _inc.source + '，' + _inc.data.length + ' 个盒号');
          await this.handleDownloadSuccess(_inc.data, _inc.source, {
            priceOnly: !!_inc.priceOnly,
            incremental: true,
            version: this.latestVersion,
            stamp: dataSources.stampOfBoxes(_inc.data),
            sourceId: 'api',
            etag: 'api:' + (_inc.version || '')
          });
          this.isDownloading = false;
          return;
        }
      } catch (_incErr) {
      	this.logError(_incErr);
      	console.warn('[增量更新] 降级为完整包下载:', _incErr);
      }

      // ② 完整包：源顺序 + 上次探测结果优先
      let sourceList = this.buildSourceList(this.getDataSourceOrder());
      const prefer = (opts && opts.prefer) || (this.lastProbe && this.lastProbe.picked) || null;
      if (prefer && prefer.id) {
        const arr = sourceList.slice();
        const idx = arr.findIndex(function (x) { return x.id === prefer.id; });
        if (idx > 0) {
          const one = arr.splice(idx, 1)[0];
          arr.unshift(one);
          sourceList = arr;
        }
      }

      for (let i = 0; i < sourceList.length; i++) {
        const source = sourceList[i];
        console.log(`[下载数据] 尝试源 ${i + 1}/${sourceList.length}: ${source.name}`);
        try {
          const r = await dataSources.fetchBoxData(source);
          const stamp = dataSources.stampOfBoxes(r.data);
          await this.handleDownloadSuccess(r.data, source.name, {
            version: this.latestVersion,
            stamp: stamp,
            sourceId: source.id,
            etag: r.etag || "",
            url: r.url || source.url
          });
          this.isDownloading = false;
          return;
        } catch (err) {
        	this.logError(err);
          console.warn(`[下载数据] 源 ${source.name} 失败:`, err.message || err);
        }
      }
      this.isDownloading = false;
      this.handleDownloadFail();
    },
    // 构建数据源列表：顺序由 utils/dataSources.js 统一决定
    //   自动匹配开启 → 内置优先顺序（GitHub 直连最优先）
    //   自动匹配关闭 → 用户拖拽出来的顺序
    buildSourceList(order, primaryUrl) {
      const ids = (Array.isArray(order) && order.length) ? order : dataSources.getOrder();
      const out = [];
      const seen = {};
      for (const id of ids) {
        if (seen[id]) continue;
        const s = dataSources.getSource(id);
        if (!s) continue;
        seen[id] = 1;
        out.push({ id: s.id, name: s.label, url: s.url, kind: s.kind });
      }
      return out;
    },
    // 读取下载顺序。自动匹配开启时忽略用户排序（设置页也会禁用拖拽）
    getDataSourceOrder() {
      return dataSources.getOrder();
    },
    // 尝试从单个源下载
    tryDownloadFromSource(url) {
      return new Promise((resolve, reject) => {
        uni.request({
          url,
          method: "GET",
          timeout: 10e3,
          success: (res) => {
            if (res.statusCode === 200) {
              if (typeof res.data === "object" && res.data.message && res.data.message.includes("429")) {
                reject(new Error("429 Rate Limited"));
                return;
              }
              // 自建接口返回 { ok, version, records: {盒号: 记录} }，转成客户端用的数组
              let payload = res.data;
              let payloadVersion = "";
              if (payload && !Array.isArray(payload) && payload.records && typeof payload.records === "object") {
                const recs = payload.records;
                payloadVersion = payload.version || "";
                payload = Object.keys(recs).map(function (k) { return recs[k]; });
              }
              if (!Array.isArray(payload) || payload.length === 0) {
                reject(new Error("数据格式不正确"));
                return;
              }
              resolve({ success: true, data: payload, version: payloadVersion });
            } else if (res.statusCode === 429) {
              reject(new Error("429 Rate Limited"));
            } else {
              reject(new Error(`HTTP ${res.statusCode}`));
            }
          },
          fail: (err) => {
            reject(err);
          }
        });
      });
    },
    /**
     * 校准各源的 ETag 记账。
     * 下载/增量只写了「这次用的那个源」的 ETag，其余源的记账停在旧值，于是下次探测
     * 永远判「变了」——更新完刷新或重启小程序又弹「发现数据更新」就是这么来的。
     * 这里在后台补一次探测，把当前真实 ETag 记下来；失败无所谓，还有 15 分钟的新鲜期兜着。
     */
    calibrateSourceEtags(delay = 2500) {
      setTimeout(async () => {
        try {
          const before = dataSources.readState();
          // 只校准自建接口：它现在既是首选源、又是「有没有更新」的判据。
          // 顺带把两个直连源一起探没有意义 —— 它们在小程序里常常根本不通，
          // 每探一次就是一次 HEAD 失败，白白刷高网络请求失败率。
          const ids = dataSources.isDevChannel() ? null : ["api"];
          const probe = await dataSources.probeAll(ids, before, ids ? 1 : 3);
          const etags = Object.assign({}, before.etags);
          let n = 0;
          (probe || []).forEach((r) => {
            if (r && r.ok && r.etag) {
              etags[r.id] = r.etag;
              n++;
            }
          });
          if (!n) return;
          dataSources.writeState({ etags: etags });
          console.log("[版本信息] 已校准 " + n + " 个源的 ETag");
        } catch (e) {
          // 校准失败不影响任何功能
        }
      }, delay);
    },

    /** 首页模块：是否显示 */
    mShow(id) {
      return homeModules.isShown(this.homeModules || {}, id);
    },

    /** 首页模块：排位（CSS order，越小越靠前） */
    mOrder(id) {
      return homeModules.orderOf(this.homeModules || {}, id);
    },

    /** 工具箱固定排位：工具顺序本身不可调，只能整体相对其他模块挪 */
    fixedOrder(key) {
      return homeModules.FIXED_ORDER[key] || 100;
    },

    reloadHomeModules() {
      this.homeModules = homeModules.readConfig();
      this.recentStyle = homeModules.readRecentStyle();
    },

    /** 解析数据里的日期（兼容 2024/04/28、2023/11/07、2026/12/4 三种写法） */
    parseBoxDate(str) {
      if (!str) return null;
      const m = String(str).match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
      if (!m) return null;
      const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
      return isNaN(d.getTime()) ? null : d;
    },

    /**
     * 近期消息：从数据里挑「离今天最近」的上新 / 复刻。
     * 规则：45 天内的未来事件优先（还有 X 天）；没有就看刚过去的（已过去 X 天）。
     * 下个活动写进 Box_Id.json 后自动顶替，不需要改代码。
     */
    refreshRecentEvent() {
      try {
        const arr = Array.isArray(this.characterData) ? this.characterData : [];
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const evs = [];
        const pushEv = (id, kind, raw) => {
          const d = this.parseBoxDate(raw);
          if (!d) return;
          const diff = Math.round((d.getTime() - today.getTime()) / 86400000);
          evs.push({ id: String(id), kind, date: d, diff });
        };
        arr.forEach((b) => {
          if (!b || !b.Box_id) return;
          const rep = b.replicate === true || String(b.replicate) === "true";
          if (rep) {
            pushEv(b.Box_id, "replicate", b.replicate_date);
            pushEv(b.Box_id, "replicate", b.replicate_date_01);
          }
          pushEv(b.Box_id, "release", b.release_date);
        });
        if (!evs.length) {
          this.recentEvent = null;
          return;
        }
        const upcoming = evs.filter((e) => e.diff >= 0 && e.diff <= 45).sort((a, b) => a.diff - b.diff);
        const past = evs.filter((e) => e.diff < 0).sort((a, b) => b.diff - a.diff);
        const pick = upcoming[0] || past[0];
        if (!pick) {
          this.recentEvent = null;
          return;
        }
        let deltaText = "今天";
        if (pick.diff > 0) deltaText = "还有 " + pick.diff + " 天";
        else if (pick.diff < 0) deltaText = "已过去 " + Math.abs(pick.diff) + " 天";
        this.recentEvent = {
          kind: pick.kind,
          title: pick.id + " " + (pick.kind === "replicate" ? "复刻" : "上新"),
          dateKey: pick.date.getFullYear() + "-" + (pick.date.getMonth() + 1) + "-" + pick.date.getDate(),
          dateText: pick.date.getMonth() + 1 + "月" + pick.date.getDate() + "日",
          deltaText: deltaText,
          diff: pick.diff,
          // 自动推导出来的活动没有可跳的详情页：留空让状态卡走日历。
          // （旗舰店入口已经从状态卡挪到左侧 Banner 的胶囊上。）
          url: ""
        };
        this.applyManualNotice();
      } catch (e) {
        this.recentEvent = null;
      }
    },

    /**
     * 服务端「首页消息」人工兜底。
     * 默认不生效（服务端 enabled=false）：自动推导优先；后台打开开关并填了内容才覆盖。
     * 失败一律静默，不影响首页任何功能。
     */
    async loadHomeNoticeOverride() {
      if (this._manualNoticeAt && Date.now() - this._manualNoticeAt < 60 * 1000) return;
      this._manualNoticeAt = Date.now();
      try {
        const res = await new Promise((resolve, reject) => {
          uni.request({
            url: dataSources.apiBase() + "/api/app/home-notice?t=" + Date.now(),
            method: "GET",
            timeout: 6000,
            success: resolve,
            fail: reject
          });
        });
        const d = res && res.data;
        if (!d || !d.ok) return;
        // 活动时间段与人工消息开关无关：即使人工消息没开，也要拿活动列表
        if (Array.isArray(d.activities)) this.activityItems = normalizeActivities(d.activities);
        const rs = Number(d.rotateSeconds);
        this.noticeRotateMs = rs > 0 ? Math.max(2500, rs * 1000) : 4000;
        if (!d.enabled || !d.title || !d.date) {
          if (this._manualNotice) { this._manualNotice = null; this.refreshRecentEvent(); }
          return;
        }
        this._manualNotice = {
          title: String(d.title),
          date: String(d.date),
          sub: String(d.sub || ""),
          url: String(d.url || ""),
          mid: String(d.mid || "")
        };
        this.applyManualNotice();
      } catch (e) {
        // 接口没部署 / 断网：保持自动推导
      }
    },

    applyManualNotice() {
      const m = this._manualNotice;
      if (!m) return;
      const date = this.parseBoxDate(m.date);
      if (!date) return;
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const diff = Math.round((date.getTime() - today.getTime()) / 86400000);
      let deltaText = "今天";
      if (diff > 0) deltaText = "还有 " + diff + " 天";
      else if (diff < 0) deltaText = "已过去 " + Math.abs(diff) + " 天";
      this.recentEvent = {
        kind: "manual",
        badge: "消息",
        title: m.title,
        dateKey: date.getFullYear() + "-" + (date.getMonth() + 1) + "-" + date.getDate(),
        dateText: date.getMonth() + 1 + "月" + date.getDate() + "日",
        deltaText: deltaText,
        diff: diff,
        sub: m.sub,
        // 后台把某条博文设为首页近期消息时带 mid，直接定位站内博文详情
        mid: m.mid || "",
        // 后台没配链接就留空：空 → 状态卡走日历（看其他活动），
        // 不再默认指向旗舰店（旗舰店入口在左侧 Banner 上）。
        url: m.url || ""
      };
    },

    /** 近期消息竖滑切换：同步底部圆点高亮（autoplay / 手滑 / 点圆点都会走到这里） */
    onNoticeChange(e) {
      const cur = e && e.detail ? Number(e.detail.current) || 0 : 0;
      if (cur !== this.noticeIndex) this.noticeIndex = cur;
    },

    /** 点底部小圆点直接切到对应那条消息 */
    onNoticeDotClick(i) {
      const idx = Number(i) || 0;
      if (idx !== this.noticeIndex) this.noticeIndex = idx;
    },

    /** 近期消息卡：能对应上官博博文 → 站内博文详情；活动行→跨小程序；外链→浏览器；其余→日历 */
    async onHomeNoticeClick(n) {
      if (!n) return;
      if (n.action === "activity") {
        this.onActivityBannerClick();
        return;
      }
      // 「看详情」统一先找已采集的博文：即便 homeNotices 算的时候博文还没拉到，这里再兜一次
      let mid = n.mid || "";
      let posts = this.weiboAllPosts || [];
      // 点得快、首页博文还没回来时，等一次拉取（最多 3.5 秒）再判断，
      // 避免明明有对应博文却因为空数组落到外链/日历
      if (!mid && !posts.length) {
        try {
          const wb = await fetchWeiboHome();
          if (wb && wb.posts && wb.posts.length) {
            posts = wb.posts;
            this.weiboAllPosts = wb.posts;
          }
          if (wb && Array.isArray(wb.activities) && wb.activities.length) this.activityItems = normalizeActivities(wb.activities);
        } catch (e) {}
      }
      if (!mid && posts.length) {
        const post = matchPostForNotice(posts, {
          title: n.title,
          dateKey: n.dateKey || "",
          url: n.url || ""
        });
        if (post) mid = post.mid;
      }
      if (mid) {
        this.openWeiboPostDetail(mid);
        return;
      }
      if (n.action === "link" && !IS_DOUYIN) {
        // 后台人工消息显式配了 url 但没匹配到博文时才走外链
        openLink(n.url);
        return;
      }
      this.goCalendar();
    },

    /**
     * 去日历页看近期其他活动。
     * 日历在分包 packageA 里，跳之前不预加载：首页首屏的请求已经够多了，
     * 真有人点再让分包按需下载。
     */
    goCalendar() {
      uni.navigateTo({
        url: "/packageA/calendar/calendar",
        fail: () => uni.showToast({ title: "日历页打开失败，请稍后再试", icon: "none" })
      });
    },

    /** 小程序复制旗舰店链接，App 直接调起系统浏览器 */
    onRecentEventClick() {
      // 抖音端：不引导至第三方电商平台
      if (IS_DOUYIN) return;
      const url = (this.recentEvent && this.recentEvent.url) || SHOP_URL;
      // #ifdef APP-PLUS
      try {
        plus.runtime.openURL(url);
        return;
      } catch (e) {}
      // #endif
      uni.setClipboardData({
        data: url,
        success: () => {
          uni.showToast({ title: "旗舰店链接已复制", icon: "none", duration: 2000 });
        }
      });
    },

    /**
     * 增量同步：能拿到变化就应用，拿不到返回 false（调用方继续走整包下载）。
     * 返回 true 表示本地数据已经是最新，不需要再拉 158KB 的整包。
     */
    async applyIncremental() {
      try {
        const inc = await boxDataSync.ensure();
        if (!inc || !inc.data || !inc.data.length) return false;
        if (!inc.changed) {
          // 版本没变、价格也没变，但 Price_Meta.json 的「核对时间」可能更新了：
          // 说明这一轮核对过（价格没动），只刷新显示的核对时间，不弹任何提醒。
          if (inc.priceChecked) this.applyPriceMetaTime(inc.priceChecked, { silent: true });
          return false;
        }
        console.log('[增量] ' + inc.source + (inc.priceOnly ? '（仅市价变动）' : '（含结构变更）'));
        await this.handleDownloadSuccess(inc.data, inc.source, {
          priceOnly: !!inc.priceOnly,
          incremental: true,
          version: inc.version || "",
          sourceId: "api",
          etag: "api:" + (inc.version || ""),
          changedCount: inc.changed,
          priceUpdatedAt: inc.priceUpdatedAt || ""
        });
        return true;
      } catch (e) {
        this.logError(e);
        console.warn('[增量] 失败，回退整包下载:', e);
        return false;
      }
    },

    /** 把 ISO 时间转成本地「YYYY-MM-DD HH:mm」，转不动就原样返回 */
    formatMetaTime(iso) {
      try {
        const d = new Date(iso);
        if (isNaN(d.getTime())) return String(iso || "");
        const p = (n) => String(n).padStart(2, "0");
        return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
      } catch (e) {
        return String(iso || "");
      }
    },

    /** 记录并显示市价核对时间；silent 时不改状态文案（用于「核对过但没改价」） */
    applyPriceMetaTime(iso, opts) {
      if (!iso) return;
      const t = this.formatMetaTime(iso);
      if (!t) return;
      this.marketPriceUpdateTime = t;
      try { uni.setStorage({ key: "marketPriceUpdateTime", data: t }); } catch (e) {}
      if (!(opts && opts.silent)) this.dataStatusMessage = `市价已核对 · ${t}`;
    },

    /* ---------- 市价自动同步 ---------- */
    // 为什么需要这一段：市价可能在两次「版本更新」之间单独变，而自动更新默认是关的，
    // 用户只打开了「显示市价」——他没有任何理由还要再去点一次「更新数据」。
    // 所以只要开着显示市价，首页就自己盯着：进页面、切回前台、停留期间每 10 分钟各探一次。
    // 开销很小：light 约 200 字节 + Price_Meta 约 200 字节，没变化时不拉 records。
    loadMarketPriceFlag() {
      try {
        const v = uni.getStorageSync("showMarketPrice");
        this.marketPriceOn = v === true || v === 1 || v === "1" || v === "true";
      } catch (e) {
        this.marketPriceOn = false;
      }
    },

    startPriceTimer() {
      if (this._priceTimer) return;
      // 10 分钟一次正好等于增量引擎的会话短路窗口，不需要 force
      this._priceTimer = setInterval(() => this.syncMarketPrice(), 10 * 60 * 1000);
    },

    stopPriceTimer() {
      if (!this._priceTimer) return;
      clearInterval(this._priceTimer);
      this._priceTimer = null;
    },

    /**
     * 静默拉一次市价。返回 true 表示本地数据被换掉了。
     * @param {boolean} force 忽略 5 分钟节流（进页面/切回前台时用）
     */
    async syncMarketPrice(force) {
      if (!this.marketPriceOn) return false;
      if (!boxDataSync.isEnabled()) return false;      // 本地/自定义数据源，不联网
      if (this._priceSyncing) return false;            // 上一次还没回来

      // 增量引擎要有「上游原始记录」当基准。老版本升级上来的用户还没回填过，
      // 这时候静默补一次整包下载把基准建起来（24 小时最多一次），之后就走增量了。
      if (!boxDataSync.peek()) {
        const bt = Number(uni.getStorageSync("priceFullSyncAt") || 0);
        if (Date.now() - bt < 24 * 3600 * 1000) return false;
        this._priceSyncing = true;
        try {
          uni.setStorage({ key: "priceFullSyncAt", data: Date.now() });
          console.log("[市价自动同步] 无增量基准，先补一次整包下载");
          await this.downloadData();
        } catch (e) {
          this.logError(e);
        } finally {
          this._priceSyncing = false;
        }
        return false;
      }

      const at = Number(uni.getStorageSync("marketPriceSyncAt") || 0);
      if (!force && Date.now() - at < 5 * 60 * 1000) return false;

      this._priceSyncing = true;
      try {
        uni.setStorage({ key: "marketPriceSyncAt", data: Date.now() });
        this.latestVersion = this.latestVersion || this.currentVersion || "";
        const inc = await boxDataSync.ensure({ force: true });
        if (!inc || !inc.data || !inc.data.length) return false;
        if (!inc.changed) {
          // 版本没变：价格必然没变，只有可能刷新了「核对时间」
          if (inc.priceChecked) this.applyPriceMetaTime(inc.priceChecked, { silent: true });
          return false;
        }
        const priceOnly = !!inc.priceOnly;
        console.log("[市价自动同步] " + inc.source + (priceOnly ? "（仅市价）" : "（含结构变更）"));
        await this.handleDownloadSuccess(inc.data, inc.source, {
          priceOnly: priceOnly,
          incremental: true,
          version: inc.version || "",
          sourceId: "api",
          etag: "api:" + (inc.version || ""),
          changedCount: inc.changed,
          priceUpdatedAt: inc.priceUpdatedAt || "",
          // 后台顺手拿到的结构变更不要弹「更新成功」，只写状态文案，别打断用户
          silent: !priceOnly
        });
        return true;
      } catch (e) {
        this.logError(e);
        console.warn("[市价自动同步] 失败:", e);
        return false;
      } finally {
        this._priceSyncing = false;
      }
    },

    /* ---------- 剪贴板里的配置码 ---------- */
    // 只认「本应用导出的个性化配置码」：必须是带 app=ak-passport + kind=preferences
    // 双标记的 JSON。别的 App 分享码、普通文本、普通 JSON 全部静默忽略，不打扰。
    checkClipboardPrefCode() {
      if (this._prefCodeChecked) return;
      this._prefCodeChecked = true;
      try {
        uni.getClipboardData({
          success: (res) => {
            const text = res && res.data ? String(res.data) : "";
            if (!text || text.length < 16 || text.length > 40000) return;
            const parsed = parsePrefCode(text);
            if (!parsed.ok) return;   // 不是本应用的码：安静退出
            const h = codeHash(text);
            try {
              // 同一条码问过一次就不再问（用户点了「不用」也不用反复骚扰）
              if (uni.getStorageSync("prefCodeSeenHash") === h) return;
            } catch (e) {}
            uni.showModal({
              title: "检测到配置码",
              content: "剪贴板里有一份本应用的个性化配置（" + parsed.count + " 项）。导入会覆盖当前的个性化设置，确定导入吗？",
              confirmText: "导入",
              cancelText: "不用",
              success: (r) => {
                try { uni.setStorageSync("prefCodeSeenHash", h); } catch (e) {}
                if (!r.confirm) return;
                const ap = applyPrefCode(parsed);
                if (!ap.ok) {
                  uni.showToast({ title: "导入失败", icon: "none" });
                  return;
                }
                uni.showToast({ title: "已导入 " + ap.n + " 项设置", icon: "success" });
                this.afterPrefImport();
              }
            });
          },
          fail: () => {}
        });
      } catch (e) {
        console.warn("[配置码] 读取剪贴板失败:", e && e.message);
      }
    },

    // 导入后把首页能立刻感知的东西刷一遍（主题 / 首页布局 / 音乐条）
    afterPrefImport() {
      try { this.loadHomeLayout(); } catch (e) {}
      try { this.loadThemeSetting(); } catch (e) {}
      try { this.refreshMusicBar(); } catch (e) {}
    },
    // 处理下载成功
    async handleDownloadSuccess(rawData, sourceName, opts) {
      let data = rawData;
      if (typeof data === "string") {
        try {
          data = JSON.parse(data);
        } catch (e) {
        	this.logError(e);
          console.error( "JSON解析失败:", e);
          this.dataStatusMessage = "数据格式错误";
          return;
        }
      }
      if (!Array.isArray(data)) {
        this.dataStatusMessage = "数据格式不正确";
        return;
      }
      // 回填「上游原始记录」给增量引擎当基准。必须只做一次：
      // 之前这句写在下面的 map 回调里，等于每个盒号都把整包缓存重写一遍（95 次同步写）。
      // 增量路径自己已经写好缓存了，不需要再回填。
      // 版本优先用源返回的（自建接口会带 version），否则会把「未知版本/旧版本」写进缓存，
      // 导致下一次增量同步又判定成有变化、白白重拉一遍。
      const _v = (opts && opts.adoptVersion) || (opts && opts.version) || this.latestVersion;
      if (!(opts && opts.incremental) && _v) {
        try { boxDataSync.adopt(data, _v); } catch (e) {}
      }
      // 内容指纹：不管数据来自哪个源，同一份数据算出来一定相同。
      // 下次「检查更新」用它判断到底有没有新东西，而不是靠 Version 表里那个
      // 只有人工改才会变的版本号。
      const _stamp = (opts && opts.stamp) || dataSources.stampOfBoxes(data);
      const cleanedData = data.map((box) => {
        const cleanedBox = {};
        for (const key in box) {
          if (key === "Box_id") {
            cleanedBox[key] = String(box[key] || "");
          } else if (key.startsWith("character")) {
            cleanedBox[key] = box[key];
          } else if (key === "barcodes") {
            cleanedBox[key] = Array.isArray(box[key]) ? box[key] : [];
          } else if (key === "barcode") {
            cleanedBox[key] = typeof box[key] === "string" ? box[key] : "";
          } else {
            cleanedBox[key] = String(box[key] || "");
          }
        }
        return cleanedBox;
      });
      this.characterData = cleanedData;
      this.refreshRecentEvent();
      this.dataBoxCount = cleanedData.length;
      // 版本号优先用增量引擎给的那个（就是服务端指纹聚合的 version），
      // 后台静默同步时 latestVersion 可能是空的，不能让它把版本写成 "未知版本"
      this.currentVersion = (opts && opts.version) || this.latestVersion || this.currentVersion || (_stamp ? _stamp.slice(0, 8) : "未知版本");
      if (!this.latestVersion && opts && opts.version) this.latestVersion = opts.version;
      console.log( `[下载数据] 成功从 ${sourceName} 获取数据`);
      uni.setStorage({
        key: "arknightsData",
        data: cleanedData,
        success: () => {
          // 同步状态：内容指纹 + 每个源这次看到的 ETag。
          // 只有真正落盘成功才写，避免「存盘失败却标记成已同步」。
          try {
            const cur = dataSources.readState();
            const etags = Object.assign({}, cur.etags);
            if (opts && opts.sourceId) {
              const _et = (opts && opts.etag) || "";
              // 空版本号不能记成 "api:" —— 探测端拿到的是 "api:<真版本>"，写进去就是个
              // 永远对不上的值，下次下拉刷新又会判「有新数据」。宁可留旧值，让
              // calibrateSourceEtags 用真实探测结果补上。
              if (_et) etags[opts.sourceId] = _et;
              else if (opts.sourceId !== "api") etags[opts.sourceId] = "body:" + _stamp;
            }
            dataSources.writeState({
              stamp: _stamp,
              count: cleanedData.length,
              at: Date.now(),
              source: (opts && opts.sourceId) || cur.source || "",
              etags: etags
            });
            // 其他源的 ETag 记账还停在旧值，后台补一次，避免下次进去误判「有新数据」
            this.calibrateSourceEtags();
          } catch (e) {}
          const now = /* @__PURE__ */ new Date();
          this.localUpdateTime = `${now.getFullYear()}-${(now.getMonth() + 1).toString().padStart(2, "0")}-${now.getDate().toString().padStart(2, "0")} ${now.getHours().toString().padStart(2, "0")}:${now.getMinutes().toString().padStart(2, "0")}`;
          uni.setStorage({ key: "localUpdateTime", data: this.localUpdateTime });
          uni.setStorage({ key: "cloudUpdateTime", data: this.cloudUpdateTime });
          uni.setStorage({ key: "dataVersion", data: this.currentVersion });
          uni.setStorage({ key: "dataUrl", data: (opts && opts.url) || this.dataUrl });
          this.hasUpdate = false;
          const priceOnly = !!(opts && opts.priceOnly);
          if (priceOnly) {
            // 版本变了但只有市价变：轻量提醒，不弹「更新成功」那种重提示。
            // 时间优先用 Price_Meta.json 的核对时间（这才是「这轮价格是什么时候核的」），
            // 拿不到才退回本地当前时间。
            const metaIso = opts && opts.priceUpdatedAt ? opts.priceUpdatedAt : "";
            const t = metaIso ? this.formatMetaTime(metaIso) : this.formatLocalTime(now);
            this.marketPriceUpdateTime = t;
            uni.setStorage({ key: "marketPriceUpdateTime", data: t });
            this.dataStatusMessage = `市价已更新 · ${t}`;
            if (this.updateNotifyEnabled !== false) {
              uni.showToast({ title: "市价已更新", icon: "none", duration: 1800 });
            }
            // 系统通知 / PushPlus：只在用户开了市价展示且没关市价提醒时才发
            try {
              fireMarketPriceUpdate({
                // 真正有价变动的盒号数（不是列表总数 95，那样文案永远是「95 个盒号有变动」）
                count: (opts && opts.changedCount) || cleanedData.length,
                time: t,
                version: this.currentVersion || this.latestVersion || ""
              });
            } catch (e) {}
            console.log("[市价热更新] 已刷新市价", t);
          } else {
            this.dataStatusMessage = `数据更新成功 ${this.currentVersion} (${cleanedData.length} 个盒号)`;
            // 后台静默同步（用户没点任何按钮）时不弹 toast，光改状态文案就够
            if (!(opts && opts.silent)) {
              uni.showToast({
                title: `更新成功 [${sourceName}]`,
                icon: "success",
                duration: 2e3
              });
            }
          }
          const searchSettings = uni.getStorageSync("searchSettings") || {};
          const existingSearchWords = uni.getStorageSync("searchWords");
          const hasEnglishSearchData = Array.isArray(existingSearchWords) && existingSearchWords.some((w) => w && w.englishname);
          if (!priceOnly && !searchSettings.english && !hasEnglishSearchData && uni.getStorageSync('englishSearchHintDismissed') !== 'true') {
            setTimeout(() => {
              uni.showModal({
                title: "建议开启英文名搜索",
                content: "数据下载成功！建议前往「设置 → 搜索设置」开启「英文名搜索」功能，可使用英文名快速搜索干员（如 Amiya、W、Skadi 等）。",
                showCancel: true,
                cancelText: "暂不需要",
                confirmText: "去设置",
                success: (res) => {
                  uni.setStorageSync('englishSearchHintDismissed', 'true');
                  if (res.confirm) {
                    uni.navigateTo({ url: "/packageA/Setting/Setting" });
                  }
                }
              });
            }, 1500);
          }
          if (this.autoUpdateEnabled) {
            this.lastAutoUpdateCheckTime = this.formatLocalTime(/* @__PURE__ */ new Date());
            this.calculateNextUpdateTime();
          }
        },
        fail: (e) => {
          console.error( "存储数据失败:", e);
          this.dataStatusMessage = "数据下载成功但存储失败";
        }
      });
    },
    // 处理下载失败
    handleDownloadFail() {
      this.dataStatusMessage = "下载失败，所有数据源均不可用";
      if (this.dataBoxCount === 0) {
        setTimeout(() => {
          uni.showModal({
            title: "网络错误",
            content: "无法下载干员数据，请检查网络连接后重试",
            showCancel: false
          });
        }, 500);
      } else {
        uni.showToast({
          title: "更新失败，使用本地缓存",
          icon: "none",
          duration: 2e3
        });
      }
    },
    // ========== 工具箱管理相关方法 ==========
    // 开始编辑模式
    startEditingMode() {
      this.initDefaultToolsConfig();
      this.editingTools = JSON.parse(JSON.stringify(this.toolsConfig));
      this.isEditingTools = true;
      haptic('medium');
    },
    // 取消编辑
    cancelEditing() {
      this.isEditingTools = false;
      this.editingTools = [];
    },
    // 保存工具箱配置
    saveToolsConfig() {
      const orderMap = this.editingTools.map((tool, i) => ({
        id: tool.id,
        order: i + 1,
        visible: tool.visible !== false,
        pinned: tool.pinned === true
      }));
      uni.setStorageSync("toolsConfig", orderMap);
      console.log( "【保存工具配置】保存了", orderMap.length, "个工具的顺序/可见性");
      this.initDefaultToolsConfig();
      this.loadPrtsToolsConfig();
      this.isEditingTools = false;
      this.editingTools = [];
      uni.showToast({
        title: "配置已保存",
        icon: "success",
        duration: 1500
      });
    },
    // 初始化默认工具箱配置
    initDefaultToolsConfig(forceReset = false) {
      let defaultTools = [
        {
          id: "search",
          name: "通行证查询",
          desc: "查询干员所在的盒号&盒内信息",
          icon: "/static/search-icon.png",
          url: "/pages/Search/Search",
          visible: true,
          order: 1,
          showNew: false
        },
        {
          id: "list",
          name: "通行证列表",
          desc: "查看所有通行证及干员列表信息",
          icon: "/static/list-tool.png",
          url: "/pages/list/list",
          visible: true,
          order: 2,
          showNew: false
        },
        {
          id: "gacha",
          name: "模拟抽卡",
          desc: "模拟通行证抽卡/线下对战",
          icon: "/static/gacha_simulated-tool.png",
          url: "/packageB/pages/gacha_simulated/gacha_simulated",
          visible: true,
          order: 3,
          showNew: false
        },
		{
		  id: "gacha_next",
		  name: "模拟抽卡Next",
		  desc: "全新模拟抽卡测试中...",
		  icon: "/static/gacha_simulated-tool-next.png",
		  url: "/packageB/pages/gacha_next/gacha_next",
		  visible: true,
		  order: 4,
		  showNew: true
		},
        {
          id: "mystarbox",
          name: "我的收藏",
          desc: "查看您收藏的通行证&干员",
          icon: "/static/mystarbox-tool.png",
          url: "/packageB/pages/mystarbox/mystarbox",
          visible: true,
          order: 5,
          showNew: false
        },
        {
          id: "questionnaire",
          name: "前往元宝小程序帮查>",
          desc: "元宝小程序提供服务，仅供娱乐，精度较低、无法联系上下文，慎用！！",
          icon: "",
          url: "",
          visible: true,
          order: 6,
          showNew: false,
          specialAction: "gotoaitools"
        },
        {
          id: "share",
          name: "通行证展柜",
          desc: "对自己拥有的通行证进行炫耀/出物发布/换物分享",
          icon: "/static/share.png",
          url: "/package_card/card_share/card_share",
          visible: true,
          order: 7,
          showNew: false
        },
        {
          id: "scanBarcode",
          name: "条码扫描",
          desc: "扫描通行证包装盒条码快速查询盒号并点亮干员",
          icon: "/static/scan-barcode.png",
          url: "/pages/scan_barcode/scan_barcode",
          visible: true,
          order: 8.5,
          showNew: true
        },
        {
          id: "dailyRecommend",
          name: "今日宜挂",
          desc: "选个场景，看看你今天适合挂谁的通行证",
          icon: "/static/daily-recommend-icon.png",
          url: "/pages/daily_recommend/daily_recommend",
          visible: true,
          order: 8.7,
          showNew: true
        },
        {
          id: "weibo",
          name: "官博消息",
          desc: "明日方舟官博上新/置顶博文与上新时间点提醒",
          icon: "/static/weibo-tool.png",
          url: "/packageA/weibo/weibo",
          visible: true,
          order: 6.4,
          showNew: true
        },
        {
          id: "passportGame",
          name: "通行证游乐场",
          desc: "竞猜 / 速配 / 接龙，看看你对通行证有多熟",
          icon: "/static/passport-game.png",
          url: "/packageB/pages/passport_game/passport_game",
          visible: true,
          order: 8.8,
          showNew: true
        },
        {
          id: "survey",
          name: "帮助我们完善工具",
          desc: "为了让工具更好用，欢迎各位博士们让我们提交通行证相关信息~",
          icon: "/static/questionnaire-tool.png",
          url: "",
          visible: true,
          order: 9,
          showNew: false,
          specialAction: "gotoquestionnaire"
        },
        {
          id: "setting",
          name: "设置",
          desc: "部分特别功能个性化",
          icon: "/static/Setting-tool.png",
          url: "/packageA/Setting/Setting",
          visible: true,
          order: 10,
          showNew: false
        },
        {
          id: "aboutus",
          name: "关于我们",
          desc: "了解我们及社媒账号",
          icon: "/static/aboutus-tool.png",
          url: "/packageA/aboutus/aboutus",
          visible: true,
          order: 11,
          showNew: false
        },
        {
          id: "calendar",
          name: "通行证日历",
          desc: "以日历形式查看盒子上线时间线",
          icon: "/static/calendar-tool.png",
          url: "/packageA/calendar/calendar",
          // specialAction: 'comingsoon',
          visible: true,
          order: 12,
          showNew: true
        },
        {
          id: "friendLinks",
          name: "蟑螂の通行证友情小工具",
          desc: "与通行证相关的实用工具",
          icon: "/static/link-tool.png",
          url: "/pages/friend_links/friend_links",
          visible: true,
          order: 12.5,
          showNew: true
        },
        // {
        //     id: 'trade-board',
        //     name: '交换信息',
        //     desc: '发布求购/出售/交换通行证信息',
        //     icon: '/static/trade-board-tool.png',
        //     specialAction: 'comingsoon',
        //     visible: true,
        //     order: 11,
        //     showNew: true
        // },
		
        {
          id: "comingsoon",
          name: "敬请期待",
          desc: "新功能即将上线",
          icon: "/static/threepoint.png",
          url: "",
          visible: true,
          order: 13,
          showNew: false,
          specialAction: "update"
        }
      ];
      // #ifdef MP-TOUTIAO
      // 抖音合规：隐藏所有可能涉及第三方引流的入口（PRTS帮查/元宝、友情外链、问卷）
      // 编辑/管理列表与缓存里的旧配置也在合并前统一移除
      const DOUYIN_BLOCKED_TOOLS = ["questionnaire", "friendLinks", "survey"];
      defaultTools = defaultTools.filter((tool) => DOUYIN_BLOCKED_TOOLS.indexOf(tool.id) === -1);
      // #endif
      // 极简模式下默认留在一级菜单的核心功能
      const DEFAULT_PINNED_IDS = ["search", "list", "setting"];
      defaultTools.forEach((tool) => {
        if (typeof tool.pinned !== "boolean") {
          tool.pinned = DEFAULT_PINNED_IDS.indexOf(tool.id) >= 0;
        }
      });
      if (!forceReset) {
        const savedOrder = uni.getStorageSync("toolsConfig");
        console.log( "【初始化工具配置】读取本地缓存, forceReset=false, savedOrder存在:", !!savedOrder);
        if (savedOrder && Array.isArray(savedOrder) && savedOrder.length > 0) {
          const savedMap = {};
          savedOrder.forEach((item) => {
            savedMap[item.id] = item;
          });
          defaultTools.forEach((tool) => {
            if (savedMap[tool.id]) {
              tool.order = savedMap[tool.id].order || tool.order;
              tool.visible = savedMap[tool.id].visible !== false ? true : false;
              if (typeof savedMap[tool.id].pinned === "boolean") {
                tool.pinned = savedMap[tool.id].pinned;
              }
            }
          });
          defaultTools.sort((a, b) => a.order - b.order);
          this.toolsConfig = defaultTools;
          console.log( "【初始化工具配置】使用已缓存的工具顺序，共", defaultTools.length, "个");
          return;
        }
      }
      this.toolsConfig = defaultTools;
      uni.setStorageSync("toolsConfig", defaultTools.map((t) => ({ id: t.id, order: t.order, visible: t.visible, pinned: t.pinned })));
      console.log( "使用默认工具箱配置");
    },
    // 长按开始编辑
    startToolEditing(tool) {
      this.startEditingMode();
    },
    // 工具卡片触摸开始（简化版本，只保留长按功能）
    handleToolTouchStart(tool, event) {
      if (this.longPressTimer) {
        clearTimeout(this.longPressTimer);
      }
      this.longPressTimer = setTimeout(() => {
        this.startToolEditing(tool);
        this.isLongPressing = true;
      }, 800);
    },
    // 工具卡片触摸结束（简化版本）
    handleToolTouchEnd() {
      if (this.longPressTimer) {
        clearTimeout(this.longPressTimer);
        this.longPressTimer = null;
      }
      if (!this.isLongPressing) {
        this.isLongPressing = false;
      }
    },
    // 切换工具可见性
    toggleToolVisibility(index) {
      if (this.isEditingTools) {
        this.editingTools[index].visible = !this.editingTools[index].visible;
      } else {
        this.tempToolsConfig[index].visible = !this.tempToolsConfig[index].visible;
      }
    },
    // 删除工具
    deleteTool(index) {
      if (this.editingTools.length <= 1) {
        uni.showToast({
          title: "至少保留一个工具",
          icon: "none"
        });
        return;
      }
      uni.showModal({
        title: "确认删除",
        content: "确定要删除这个功能吗？删除后可以重置恢复",
        success: (res) => {
          if (res.confirm) {
            this.editingTools.splice(index, 1);
            uni.showToast({
              title: "删除成功",
              icon: "success"
            });
          }
        }
      });
    },
    // 重置工具箱配置
    resetToolsConfig() {
      uni.showModal({
        title: "确认重置",
        content: "确定要重置工具箱配置为默认设置吗？",
        success: (res) => {
          if (res.confirm) {
            this.initDefaultToolsConfig(true);
            if (this.isEditingTools) {
              this.startEditingMode();
            }
            uni.showToast({
              title: "已重置为默认配置",
              icon: "success"
            });
          }
        }
      });
    },
    // 上移工具
    moveToolUp(index) {
      if (index > 1) {
        const targetIndex = index - 2;
        const temp = this.editingTools[index];
        this.editingTools[index] = this.editingTools[targetIndex];
        this.editingTools[targetIndex] = temp;
        haptic('light');
      }
    },
    // 下移工具
    moveToolDown(index) {
      if (index < this.editingTools.length - 2) {
        const targetIndex = index + 2;
        const temp = this.editingTools[index];
        this.editingTools[index] = this.editingTools[targetIndex];
        this.editingTools[targetIndex] = temp;
        haptic('light');
      }
    },
    // 左移工具（从右侧移到左侧）
    moveToolLeft(index) {
      if (index % 2 === 1) {
        const targetIndex = index - 1;
        const temp = this.editingTools[index];
        this.editingTools[index] = this.editingTools[targetIndex];
        this.editingTools[targetIndex] = temp;
        haptic('light');
      }
    },
    // 右移工具（从左侧移到右侧）
    moveToolRight(index) {
      if (index % 2 === 0 && index < this.editingTools.length - 1) {
        const targetIndex = index + 1;
        const temp = this.editingTools[index];
        this.editingTools[index] = this.editingTools[targetIndex];
        this.editingTools[targetIndex] = temp;
        haptic('light');
      }
    },
    // 获取可见的工具
    getVisibleTools() {
      return this.toolsConfig.filter((tool) => tool.visible).sort((a, b) => a.order - b.order);
    },
    // 获取可见工具数量
    getVisibleCount() {
      if (this.isEditingTools) {
        return this.editingTools.filter((tool) => tool.visible).length;
      } else {
        return this.toolsConfig.filter((tool) => tool.visible).length;
      }
    },
    // 处理工具点击
    // ========== 首页展示样式（宫格 / 列表 / 极简）==========
    // 读取展示样式（设置页写入 storage，onShow 时同步）
    loadHomeLayout() {
      let layout = "grid";
      try {
        const saved = uni.getStorageSync("homeLayout");
        if (["grid", "list", "minimal"].indexOf(saved) >= 0) layout = saved;
      } catch (e) {}
      if (layout !== this.homeLayout) {
        this.minimalExpanded = false;
      }
      this.homeLayout = layout;
    },
    // 极简模式：展开/收起二级收纳组
    toggleMinimalExpand() {
      this.minimalExpanded = !this.minimalExpanded;
    },
    // 编辑模式：切换「设为核心 / 收纳到二级」
    toggleToolPinned(index) {
      const tool = this.editingTools[index];
      if (!tool) return;
      tool.pinned = !(tool.pinned === true);
      this.editingTools = [...this.editingTools];
      haptic('light');
      const pinnedCount = this.editingTools.filter((t) => t.visible !== false && t.pinned === true).length;
      if (pinnedCount === 0) {
        uni.showToast({ title: "建议至少保留 1 个核心功能", icon: "none", duration: 1800 });
      }
    },
    handleToolClick(tool) {
      if (this.isEditingTools)
        return;
      if (tool.specialAction) {
        if (tool.specialAction === "gotoquestionnaire") {
          this.gotoquestionnaire();
        } else if (tool.specialAction === "gotoaitools") {
          this.gotoaitools();
        } else if (tool.specialAction === "update") {
          this.update();
        } else if (tool.specialAction === "gotoWebPrtsTools") {
          this.gotoWebPrtsTools();
        } else if (tool.specialAction === "comingsoon") {
          uni.showToast({
            title: "该功能正在内测中，敬请期待",
            icon: "none",
            duration: 2e3
          });
        }
      } else if (tool.url) {
        this.navigateTo(tool.url);
      }
    },
    // 初始化彩蛋数组 - 请您在这里填写彩蛋内容
    initEasterEggs() {
      this.easterEggs = [
        "3 2 5 ，你应该知道是什么意思吧？(本彩蛋灵感来源MAA)",
        "big~super~cup!!!",
        "正在连接至神经网络...",
        "终于可以像别人一样在这里大胆写一些彩蛋了~",
        "不管你是谁，请支持明日方舟和罗小黑战记二联！"
      ];
    },
    // 处理版权文本点击
    // 修改后：
    handleCopyrightClick() {
      this.copyrightClickCount++;
      uni.setStorageSync("copyrightClickCount", this.copyrightClickCount);
      if (this.copyrightClickCount % 3 === 0) {
        this.showEasterEggText();
      }
      if (this.copyrightClickCount === 1 || this.copyrightClickCount === 2) {
        uni.showToast({
          title: `再点击${3 - this.copyrightClickCount}次`,
          icon: "none",
          duration: 1e3
        });
      }
    },
    // 修改后：
    showEasterEggText() {
      if (this.easterEggs.length === 0) {
        console.warn( "彩蛋数组为空，请先在 initEasterEggs 方法中填写彩蛋内容");
        return;
      }
      const randomIndex = Math.floor(Math.random() * this.easterEggs.length);
      this.easterEggText = this.easterEggs[randomIndex];
      this.showEasterEgg = true;
      this.originalCopyrightTexts = [
        this.easterEggText,
        this.easterEggText
      ];
    }
  }
}

</script>
<style>
/* ========== 简约风格（默认） ========== */
.container {
		padding: 0 20rpx 30rpx;
		background-color: #f5f5f5;
		min-height: 100vh;
}

/* 首页正文流：模块靠 order 排序；工具与更新按钮是固定 order，不参与可调范围 */
.home-flow {
	display: flex;
	flex-direction: column;
	align-items: stretch;
}/* ========== 界园风格（粉绿渐变风格） ========== */
.container.theme-jieyuan {
		background: linear-gradient(180deg, #fdf6f0 0%, #f5ede8 100%);
		position: relative;
}

	/* 界园风格淡纹背景 */
.container.theme-jieyuan::before {
		content: '';
		position: fixed;
		top: 0;
		left: 0;
		right: 0;
		bottom: 0;
		background-image:
			radial-gradient(circle at 15% 25%, rgba(226, 88, 132, 0.07) 0%, transparent 45%),
			radial-gradient(circle at 85% 75%, rgba(57, 147, 131, 0.07) 0%, transparent 45%);
		pointer-events: none;
		z-index: 0;
}

	/* ========== 公告栏样式 ==========

	/* 简约风格 */
.notice-section {
		background-color: #fff;
		border-radius: 16rpx;
		padding: 30rpx;
		box-shadow: 0 4rpx 20rpx rgba(0, 0, 0, 0.05);
		margin-bottom: 30rpx;
		border-left: 8rpx solid #409EFF;
		margin-top: 20rpx;
		overflow: hidden;
}/* 界园风格 */
.container.theme-jieyuan .notice-section {
		background: rgba(255, 255, 255, 0.85);
		border-radius: 12rpx;
		border: none;
		border-left: 6rpx solid #e25884;
		box-shadow: 0 4rpx 20rpx rgba(226, 88, 132, 0.12);
		position: relative;
}
.container.theme-jieyuan .notice-section::before {
		content: '';
		position: absolute;
		top: 0;
		left: 0;
		width: 30rpx;
		height: 30rpx;
		border-top: 3rpx solid #e25884;
		border-left: none;
}
.container.theme-jieyuan .notice-section::after {
		content: '';
		position: absolute;
		bottom: 0;
		right: 0;
		width: 30rpx;
		height: 30rpx;
		border-bottom: 3rpx solid #399383;
		border-right: 3rpx solid #399383;
}
.notice-header {
		display: flex;
		align-items: center;
		margin-bottom: 0rpx;
		position: relative;
}

	/* 关闭按钮样式 */
.notice-close {
		margin-right: 15rpx;
		padding: 8rpx;
		border-radius: 50%;
		transition: background-color 0.3s;
		display: flex;
		align-items: center;
		justify-content: center;
}
.notice-close:active {
		background-color: #f0f0f0;
}.close-btn {
		width: 32rpx;
		height: 32rpx;
		font-size: 32rpx;
		color: #999;
		display: flex;
		align-items: center;
		justify-content: center;
		line-height: 1;
}.notice-icon {
		width: 36rpx;
		height: 36rpx;
		margin-right: 15rpx;
}
.notice-title {
		font-size: 30rpx;
		font-weight: bold;
		color: #409EFF;
		flex: 1;
}.container.theme-jieyuan .notice-title {
		color: #e25884;
		text-shadow: 0 0 10rpx rgba(226, 88, 132, 0.4);
}

	/* 展开/收起按钮样式 */
.notice-toggle {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		color: #409EFF;
		font-size: 26rpx;
		padding: 8rpx;
		border-radius: 8rpx;
		transition: all 0.3s;
}
.notice-toggle:active {
		background-color: #f0f0f0;
}.toggle-text {
		margin-right: 10rpx;
}
.toggle-icon {
		width: 24rpx;
		height: 24rpx;
		transition: transform 0.3s ease;
}
.toggle-icon.rotate {
		transform: rotate(180deg);
}

	/* 整个公告栏展开/收起过渡动画 */
.notice-expandable {
		max-height: 0;
		opacity: 0;
		overflow: hidden;
		transition: all 0.3s ease-in-out;
}
.notice-expandable.expanded {
		max-height: 1000rpx; /* 足够大的值，确保能容纳展开的内容 */
		opacity: 1;
}
.notice-expandable.collapsed {
		max-height: 0;
		opacity: 0;
}

	/* 滚动公告栏样式调整 */
.notice-bar-container {
		margin-bottom: 20rpx;
		margin-top: 20rpx;
		transition: all 0.3s ease-in-out;
}
.notice-content {
		position: relative;
		transition: all 0.3s ease-in-out;
}
.notice-text {
		font-size: 28rpx;
		color: #666;
		line-height: 1.6;
		display: block;
		word-break: break-word;
		transition: all 0.3s ease-in-out;
}
.notice-rich {
		display: block;
		font-size: 28rpx;
		line-height: 1.6;
		color: inherit;
		word-break: break-word;
}/* 文本展开/收起过渡动画 */
.text-collapsed {
		max-height: 134rpx; /* 3 行（28rpx × 1.6 × 3） */
		overflow: hidden;
		opacity: 0.92;
}
.text-expanded {
		max-height: 4000rpx; /* 足够大的值，确保能容纳展开后的富文本 */
		opacity: 1;
}

	/* 展开/收起按钮 */
.notice-expand {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		margin-top: 15rpx;
		padding-top: 10rpx;
		width: 100%;
		transition: all 0.3s ease-in-out;
}

	/* ========== 展开/收起按钮样式 ========== */
.expand-btn {
		background-color: #f0f0f0;
		color: #666;
		font-size: 24rpx;
		border-radius: 10rpx;
		padding: 15rpx 20rpx;
		border: none;
		line-height: 1;
		transition: all 0.2s ease;
}
.expand-btn:active {
		background-color: #e0e0e0;
		transform: scale(0.95);
}/* ========== 轮播图样式 ========== */

	/* 简约风格 */
.carousel-section {
		position: relative;
		background-color: #fff;
		border-radius: 16rpx;
		padding: 20rpx;
		box-shadow: 0 4rpx 20rpx rgba(0, 0, 0, 0.05);
		margin-bottom: 30rpx;
}
.carousel {
		height: 300rpx;
		border-radius: 12rpx;
		overflow: hidden;
}
.carousel-crop {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
}
.carousel-image {
		width: 100%;
		height: 100%;
		border-radius: 12rpx;
}
/* ========== 工具箱区域样式 ========== */

	/* 简约风格 */
.tools-section {
		background-color: #fff;
		border-radius: 16rpx;
		padding: 30rpx;
		box-shadow: 0 4rpx 20rpx rgba(0, 0, 0, 0.05);
		margin-bottom: 30rpx;
}/* 工具箱标题区域 */
.tools-header {
		display: flex;
		justify-content: space-between;
		align-items: center;
		margin-bottom: 30rpx;
}
.tools-manage-btn {
		display: flex;
		align-items: center;
		padding: 10rpx 20rpx;
		background-color: #f0f0f0;
		border-radius: 8rpx;
		transition: background-color 0.3s;
}
.tools-manage-btn:active {
		background-color: #e0e0e0;
}
.manage-text {
		font-size: 24rpx;
		color: #666;
		margin-right: 10rpx;
}.manage-icon {
		width: 24rpx;
		height: 24rpx;
}
.tools-title {
		font-size: 32rpx;
		font-weight: bold;
		color: #333;
}.tools-grid {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 20rpx;
}

	/* ========== 工具卡片样式 ========== */

	/* 简约风格 */
.tool-card {
		display: flex;
		flex-direction: column;
		align-items: center;
		background-color: #f8f8f8;
		border-radius: 16rpx;
		padding: 30rpx 20rpx;
		transition: all 0.3s;
		text-align: center;
		min-height: 200rpx;
		height: auto;
		justify-content: flex-start;
		box-shadow: 0 4rpx 10rpx rgba(0, 0, 0, 0.05);
		position: relative;
}
.tool-card.editing-card {
		height: auto;
		min-height: 240rpx;
		padding: 30rpx 20rpx 40rpx 20rpx;
}
.tool-card:active {
		background-color: #e8f4ff;
		transform: scale(0.98);
}.tool-icon-container {
		position: relative; /* 为New图标提供定位上下文 */
		width: 80rpx;
		height: 80rpx;
		border-radius: 16rpx;
		display: flex;
		align-items: center;
		justify-content: center;
		margin-bottom: 15rpx;
		flex-shrink: 0;
}
.tool-icon {
		width: 50rpx;
		height: 50rpx;
}
/* NEW 角标：卡片右上角的小胶囊。
   以前用的是 200x200 的 new.png，按 52rpx 拉伸后是一块红方块、NEW 字小到看不清，
   而且父级是图标容器，位置随图标尺寸漂移 —— 现在纯 CSS 画，挂在卡片右上角。 */
.new-badge {
		position: absolute;
		top: 8rpx;
		right: 8rpx;
		padding: 2rpx 10rpx;
		border-radius: 8rpx;
		background-color: #F5453A;
		box-shadow: 0 2rpx 6rpx rgba(245, 69, 58, 0.35);
		z-index: 10;
}
.new-badge-text {
		font-size: 17rpx;
		line-height: 1.35;
		font-weight: 700;
		letter-spacing: 0.5rpx;
		color: #fff;
}
.tool-info {
		display: flex;
		flex-direction: column;
		align-items: center;
		width: 100%;
		min-width: 0;
		min-height: 90rpx;
		height: auto;
		justify-content: flex-start;
}
.tool-name {
		font-size: 28rpx;
		font-weight: bold;
		color: #333;
		margin-bottom: 8rpx;
		line-height: 1.35;
		min-height: 40rpx;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 100%;
		text-align: center;
		word-break: break-word;
}
.tool-desc {
		font-size: 24rpx;
		color: #999;
		line-height: 1.35;
		width: 100%;
		text-align: center;
		word-wrap: break-word;
		word-break: break-word;
		white-space: normal;
		overflow: visible;
}/* ========== 数据状态区域 ========== */

	/* 简约风格 */
.data-status {
		background-color: #e8f4ff;
		border-radius: 16rpx;
		padding: 25rpx;
		margin-bottom: 30rpx;
		font-size: 24rpx;
		color: #409EFF;
}/* ========== 更新提示样式 ========== */

	/* 数据更新居中弹窗 */
.update-modal-mask {
		z-index: 10000;
}
.update-found-modal {
		position: relative;
		width: 82%;
		max-width: 620rpx;
		background: #fff;
		border-radius: 24rpx;
		padding: 48rpx 36rpx 32rpx;
		box-shadow: 0 16rpx 48rpx rgba(0, 0, 0, 0.18);
		display: flex;
		flex-direction: column;
		align-items: center;
}
.avm {
		padding-top: 46rpx;
	}
	.avm-notes {
		width: 100%;
		margin: 18rpx 0 6rpx;
		padding: 18rpx 22rpx;
		background: #f7f8fb;
		border-radius: 16rpx;
		box-sizing: border-box;
	}
	.avm-note {
		display: flex;
		align-items: flex-start;
	}
	.avm-note + .avm-note {
		margin-top: 10rpx;
	}
	.avm-dot {
		color: #f6540e;
		font-size: 26rpx;
		line-height: 1.5;
		margin-right: 10rpx;
	}
	.avm-note-text {
		flex: 1;
		font-size: 25rpx;
		line-height: 1.5;
		color: #3d4c63;
		word-break: break-all;
	}
	.avm-force {
		font-size: 23rpx;
		color: #ea580c;
		margin-top: 14rpx;
		text-align: center;
	}
	.ufm-badge {
		position: absolute;
		top: -18rpx;
		left: 50%;
		transform: translateX(-50%);
		background: linear-gradient(135deg, #f59e0b 0%, #ea580c 100%);
		color: #fff;
		font-size: 20rpx;
		font-weight: 700;
		padding: 6rpx 22rpx;
		border-radius: 999rpx;
		letter-spacing: 2rpx;
		box-shadow: 0 4rpx 12rpx rgba(234, 88, 12, 0.35);
}
.ufm-title {
		font-size: 34rpx;
		font-weight: 700;
		color: #1f2937;
		margin-bottom: 12rpx;
}
.ufm-desc {
		font-size: 24rpx;
		color: #6b7280;
		text-align: center;
		line-height: 1.5;
		margin-bottom: 28rpx;
}
.ufm-versions {
		width: 100%;
		background: #f8fafc;
		border: 1rpx solid #e5e7eb;
		border-radius: 14rpx;
		padding: 16rpx 20rpx;
		margin-bottom: 28rpx;
}
.ufm-ver-row {
		display: flex;
		justify-content: space-between;
		align-items: center;
		padding: 8rpx 0;
}
.ufm-ver-label {
		font-size: 24rpx;
		color: #6b7280;
}
.ufm-ver-value {
		font-size: 24rpx;
		color: #374151;
		font-weight: 600;
}
.ufm-ver-value.highlight {
		color: #ea580c;
}
.ufm-btn {
		width: 100%;
		margin: 0 0 16rpx 0;
		font-size: 28rpx;
		font-weight: 600;
		border-radius: 999rpx;
		padding: 20rpx 0;
		line-height: 1.4;
}
.ufm-btn::after { border: none; }
.ufm-btn.primary {
		background: linear-gradient(135deg, #f59e0b 0%, #ea580c 100%);
		color: #fff;
		box-shadow: 0 8rpx 20rpx rgba(234, 88, 12, 0.3);
}
.ufm-btn-row {
		width: 100%;
		display: flex;
		gap: 16rpx;
}
.ufm-btn-row .ufm-btn {
		flex: 1;
		margin-bottom: 0;
		font-size: 24rpx;
		padding: 16rpx 0;
}
.ufm-btn.ghost {
		background: #f3f4f6;
		color: #4b5563;
		font-weight: 500;
}
.ufm-btn.mute {
		background: transparent;
		color: #9ca3af;
		font-weight: 500;
		border: 1rpx solid #e5e7eb;
}
	/* 简约风格 - 兼容旧 class */
.update-hint {
		background: linear-gradient(135deg, #fff7eb 0%, #ffe8c8 100%);
		border: 1rpx solid #ffc36b;
		border-left: 10rpx solid #ff9900;
		padding: 22rpx 24rpx;
		margin-bottom: 20rpx;
		border-radius: 12rpx;
		animation: fadeIn 0.5s ease-in-out;
		box-shadow: 0 4rpx 16rpx rgba(255, 153, 0, 0.18);
}
.update-hint-main {
		display: flex;
		flex-direction: column;
		gap: 6rpx;
		margin-bottom: 16rpx;
}
.hint-text {
		color: #d97706;
		font-size: 28rpx;
		font-weight: 700;
}
.hint-sub {
		color: #b45309;
		font-size: 22rpx;
		opacity: 0.9;
}
.update-hint-actions {
		display: flex;
		gap: 16rpx;
		flex-wrap: wrap;
}
.update-hint-btn {
		flex: 1;
		min-width: 160rpx;
		margin: 0;
		font-size: 24rpx;
		padding: 12rpx 20rpx;
		border-radius: 999rpx;
		background: linear-gradient(135deg, #f59e0b 0%, #ea580c 100%);
		color: #fff;
		font-weight: 600;
		line-height: 1.4;
		box-shadow: 0 4rpx 12rpx rgba(234, 88, 12, 0.28);
}
.update-hint-btn::after { border: none; }
.update-hint-btn.ghost {
		background: transparent;
		color: #b45309;
		border: 1rpx solid #f0b25a;
		box-shadow: none;
		font-weight: 500;
}@keyframes fadeIn {
from {
			opacity: 0;
			transform: translateY(-10px);
}
to {
			opacity: 1;
			transform: translateY(0);
}
}
.data-status-main {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		margin-bottom: 15rpx;
		flex-wrap: wrap;
}
.status-text {
		font-size: 26rpx;
		font-weight: bold;
		color: #333 !important;
		white-space: normal;
		flex: 1;
		min-width: 300rpx;
}.data-detail-item {
		color: #333 !important;
		font-size: 24rpx;
		margin-right: 20rpx;
		margin-bottom: 10rpx;
		white-space: normal;
		display: inline-block;
}
.data-details {
		display: flex;
		flex-wrap: wrap;
		line-height: 1.6;
}
.data-status-actions {
		display: flex;
		align-items: center;
		gap: 15rpx;
}

	/* ========== 更新按钮样式 ========== */
.update-btn.small {
		background-color: #409EFF;
		color: #fff;
		border-radius: 50rpx;
		font-size: 22rpx;
		padding: 8rpx 20rpx;
		line-height: 1.4;
}.update-btn-img {
		width: 36rpx;
		height: 36rpx;
		margin-right: 12rpx;
		vertical-align: middle;
}

	/* 更新按钮文字和图标居中对齐 */
.update-btn {
		background-color: #67C23A;
		color: #fff;
		border-radius: 50rpx;
		font-size: 26rpx;
		padding: 20rpx 40rpx;
		margin-bottom: 20rpx;
		display: flex;
		align-items: center;
		justify-content: center;
}.update-section {
		text-align: center;
		margin-top: 40rpx;
}@keyframes scanLine {
0% { left: -100%;
}
100% { left: 100%;
}
}

	/* 关于我们链接 */
.about-link-section {
		text-align: center;
}
.about-link {
		font-size: 26rpx;
		color: #409EFF;
		text-decoration: underline;
}
.white-button {
		width: 80%;
		border: 0 rgba(0, 0, 0, 0);
}

/* ========== 底部版权样式 ========== */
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
}/* ========== 工具箱编辑模式样式（新增） ========== */
	/* 编辑模式下的工具箱 */
.tools-grid.editing {
		position: relative;
		min-height: 400rpx;
}

	/* ========== 编辑模式下的工具卡片 ========== */
.tool-card.editing-card {
		position: relative;
		transition: transform 0.2s ease;
		background-color: #fff;
		border: 2rpx solid #f0f0f0;
		z-index: 1;
}/* ========== 删除按钮样式 ========== */
.delete-btn {
		position: absolute;
		right: -10rpx;
		top: -10rpx;
		width: 40rpx;
		height: 40rpx;
		background-color: #FF6B6B;
		border-radius: 50%;
		display: flex;
		align-items: center;
		justify-content: center;
		z-index: 10;
		box-shadow: 0 2rpx 8rpx rgba(255, 107, 107, 0.3);
}.delete-text {
		color: #fff;
		font-size: 24rpx;
		font-weight: bold;
		line-height: 1;
}

	/* 编辑模式下的工具图标容器 */
.tool-icon-container.editing {
		margin-bottom: 10rpx;
}

	/* 编辑模式下的工具信息 */
.tool-info.editing {
		height: auto;
		min-height: 80rpx;
		padding-bottom: 8rpx;
}

	/* ========== 编辑控制样式 ========== */
.tool-edit-controls {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-top: 8rpx;
		padding: 8rpx 0;
		border-top: 1rpx solid #f0f0f0;
}
.visibility-label {
		font-size: 22rpx;
		color: #666;
}.visibility-switch {
		transform: scale(0.7);
}

	/* ========== 长按提示样式 ========== */
.longpress-hint {
		position: absolute;
		bottom: 10rpx;
		left: 0;
		right: 0;
		text-align: center;
}
.hint-text {
		font-size: 20rpx;
		color: #409EFF;
		background-color: rgba(64, 158, 255, 0.1);
		padding: 4rpx 12rpx;
		border-radius: 20rpx;
		display: inline-block;
}/* 排序箭头按钮 */
.sort-arrows {
		position: absolute;
		top: 0;
		left: 0;
		right: 0;
		bottom: 0;
		pointer-events: none; /* 让点击事件穿透到下层 */
}

	/* ========== 排序箭头按钮样式 ========== */
.arrow-btn {
		position: absolute;
		width: 48rpx;
		height: 48rpx;
		background-color: rgba(64, 158, 255, 0.8);
		border-radius: 50%;
		display: flex;
		align-items: center;
		justify-content: center;
		pointer-events: auto;
		box-shadow: 0 2rpx 8rpx rgba(0, 0, 0, 0.2);
		z-index: 10;
		transition: all 0.2s;
}
.arrow-btn:active {
		background-color: rgba(64, 158, 255, 1);
		transform: scale(0.9);
}.arrow-up {
		top: -26rpx;
		left: 50%;
		margin-left: -24rpx;
}
.arrow-down {
		bottom: -26rpx;
		left: 50%;
		margin-left: -24rpx;
}
.arrow-left {
		top: 50%;
		left: -26rpx;
		margin-top: -24rpx;
}
.arrow-right {
		top: 50%;
		right: -26rpx;
		margin-top: -24rpx;
}
.arrow-icon {
		width: 20rpx;
		height: 20rpx;
}

	/* ========== 编辑模式控制栏样式 ========== */
.edit-controls-bar {
		margin-top: 30rpx;
		padding: 20rpx;
		background-color: #f8f9fa;
		border-radius: 12rpx;
}
.edit-info {
		margin-bottom: 20rpx;
}
.info-text {
		font-size: 24rpx;
		color: #666;
		display: block;
		margin-bottom: 8rpx;
}
.edit-buttons {
		display: flex;
		gap: 15rpx;
}
.edit-btn {
		flex: 1;
		border-radius: 8rpx;
		padding: 15rpx;
		font-size: 26rpx;
		border: none;
}
.edit-btn.reset {
		background-color: #FFE6E6;
		color: #FF6B6B;
}
.edit-btn.cancel {
		background-color: #f0f0f0;
		color: #666;
}
.edit-btn.save {
		background-color: #409EFF;
		color: #fff;
}/* ========== 界园风格完整样式 ========== */

	/* 轮播图 */
.container.theme-jieyuan .carousel-section {
		background: rgba(255, 255, 255, 0.85);
		border-radius: 12rpx;
		border: 1rpx solid rgba(226, 88, 132, 0.15);
		box-shadow: 0 4rpx 20rpx rgba(226, 88, 132, 0.08);
}

	/* 工具箱区域 */
.container.theme-jieyuan .tools-section {
		background: rgba(255, 255, 255, 0.85);
		border-radius: 12rpx;
		border: 1rpx solid rgba(57, 147, 131, 0.15);
		box-shadow: 0 4rpx 20rpx rgba(57, 147, 131, 0.08);
		position: relative;
		overflow: hidden;
}
.container.theme-jieyuan .tools-section::before {
		content: '';
		position: absolute;
		top: 0;
		left: 0;
		right: 0;
		height: 3rpx;
		background: linear-gradient(90deg, #e25884, #399383);
}

	/* 工具箱标题 */
.container.theme-jieyuan .tools-title {
		background: linear-gradient(90deg, #e25884, #399383);
		-webkit-background-clip: text;
		-webkit-text-fill-color: transparent;
		background-clip: text;
		font-weight: bold;
}

	/* 管理按钮 */
.container.theme-jieyuan .tools-manage-btn {
		background: linear-gradient(90deg, rgba(226, 88, 132, 0.1), rgba(57, 147, 131, 0.1));
		border-radius: 8rpx;
		border: 1rpx solid rgba(226, 88, 132, 0.3);
}
.container.theme-jieyuan .tools-manage-btn:active {
		background: linear-gradient(90deg, #e25884, #399383);
}
.container.theme-jieyuan .manage-text {
		color: #e25884;
}
.container.theme-jieyuan .tools-manage-btn:active .manage-text {
		color: #fff;
}

	/* 工具卡片 */
.container.theme-jieyuan .tool-card {
		background: rgba(255, 255, 255, 0.9);
		border-radius: 12rpx;
		border: 1rpx solid rgba(226, 88, 132, 0.12);
		box-shadow: 0 2rpx 12rpx rgba(226, 88, 132, 0.06);
}
.container.theme-jieyuan .tool-card:active {
		background: linear-gradient(135deg, rgba(226, 88, 132, 0.08), rgba(57, 147, 131, 0.08));
		border-color: rgba(226, 88, 132, 0.3);
		transform: scale(0.98);
}
.container.theme-jieyuan .tool-name {
		color: #333;
}
.container.theme-jieyuan .tool-desc {
		color: #888;
}

	/* 数据状态区域 */
.container.theme-jieyuan .data-status {
		background: rgba(255, 255, 255, 0.85);
		border-radius: 12rpx;
		border-left: 6rpx solid #399383;
		color: #399383;
		box-shadow: 0 4rpx 20rpx rgba(57, 147, 131, 0.1);
}
.container.theme-jieyuan .status-text {
		color: #333;
}
.container.theme-jieyuan .data-detail-item {
		color: #666;
}

	/* 更新提示 */
.container.theme-jieyuan .update-hint {
		background: rgba(255, 255, 255, 0.9);
		border-left: 6rpx solid #e25884;
		border-radius: 8rpx;
}
.container.theme-jieyuan .update-hint .hint-text {
		color: #e25884;
}

	/* 更新按钮 */
.container.theme-jieyuan .update-btn {
		background: linear-gradient(90deg, #e25884, #399383);
		border-radius: 50rpx;
		border: none;
		box-shadow: 0 4rpx 20rpx rgba(226, 88, 132, 0.3);
}
.container.theme-jieyuan .update-btn.small {
		background: linear-gradient(90deg, #e25884, #399383);
		border-radius: 50rpx;
		border: none;
}

	/* 展开按钮 */
.container.theme-jieyuan .expand-btn {
		background: linear-gradient(90deg, rgba(226, 88, 132, 0.1), rgba(57, 147, 131, 0.1));
		color: #e25884;
		border: 1rpx solid rgba(226, 88, 132, 0.3);
		border-radius: 10rpx;
}
.container.theme-jieyuan .expand-btn:active {
		background: linear-gradient(90deg, #e25884, #399383);
		color: #fff;
}

	/* 公告关闭按钮 */
.container.theme-jieyuan .notice-close:active {
		background-color: rgba(226, 88, 132, 0.1);
}
.container.theme-jieyuan .close-btn {
		color: #e25884;
}

	/* 公告展开收起 */
.container.theme-jieyuan .notice-toggle {
		color: #399383;
}
.container.theme-jieyuan .notice-toggle:active {
		background-color: rgba(57, 147, 131, 0.1);
}

	/* 公告正文 */
.container.theme-jieyuan .notice-text,
.container.theme-jieyuan .notice-rich {
		color: #555;
}

	/* 长按提示 */
.container.theme-jieyuan .hint-text {
		color: #399383;
		background-color: rgba(57, 147, 131, 0.1);
		border-radius: 20rpx;
}

	/* 排序箭头按钮 */
.container.theme-jieyuan .arrow-btn {
		background: linear-gradient(90deg, #e25884, #399383);
		border-radius: 50%;
		border: none;
		box-shadow: 0 2rpx 8rpx rgba(226, 88, 132, 0.3);
}
.container.theme-jieyuan .arrow-btn:active {
		opacity: 0.8;
		transform: scale(0.9);
}

	/* 编辑模式控制栏 */
.container.theme-jieyuan .edit-controls-bar {
		background: rgba(255, 255, 255, 0.85);
		border-radius: 12rpx;
		border: 1rpx solid rgba(226, 88, 132, 0.15);
}
.container.theme-jieyuan .info-text {
		color: #666;
}
.container.theme-jieyuan .edit-btn {
		border-radius: 8rpx;
		border: 1rpx solid;
}
.container.theme-jieyuan .edit-btn.reset {
		background: rgba(226, 88, 132, 0.08);
		color: #e25884;
		border-color: rgba(226, 88, 132, 0.3);
}
.container.theme-jieyuan .edit-btn.reset:active {
		background: #e25884;
		color: #fff;
}
.container.theme-jieyuan .edit-btn.cancel {
		background: rgba(0, 0, 0, 0.04);
		color: #666;
		border-color: rgba(0, 0, 0, 0.1);
}
.container.theme-jieyuan .edit-btn.cancel:active {
		background: rgba(0, 0, 0, 0.08);
}
.container.theme-jieyuan .edit-btn.save {
		background: linear-gradient(90deg, #e25884, #399383);
		color: #fff;
		border-color: transparent;
		box-shadow: 0 4rpx 12rpx rgba(226, 88, 132, 0.3);
}
.container.theme-jieyuan .edit-btn.save:active {
		opacity: 0.85;
}

	/* 编辑卡片 */
.container.theme-jieyuan .tool-card.editing-card {
		background: rgba(255, 255, 255, 0.95);
		border: 2rpx solid rgba(226, 88, 132, 0.2);
}
.container.theme-jieyuan .tool-edit-controls {
		border-top: 1rpx solid rgba(226, 88, 132, 0.1);
}
.container.theme-jieyuan .visibility-label {
		color: #666;
}

	/* 底部版权 */
.container.theme-jieyuan .footer-section::before {
		content: '';
		position: absolute;
		top: 0;
		left: 20%;
		right: 20%;
		height: 1rpx;
		background: linear-gradient(90deg, transparent, rgba(226, 88, 132, 0.3), rgba(57, 147, 131, 0.3), transparent);
}
.container.theme-jieyuan .footer-section {
		position: relative;
}
.container.theme-jieyuan .copyright-text {
		color: #888;
}

	/* 关于链接 */
.container.theme-jieyuan .about-link {
		color: #e25884;
}

	/* 调研问卷模态框 */
.modal-mask {
		position: fixed;
		top: 0;
		left: 0;
		right: 0;
		bottom: 0;
		background: rgba(0, 0, 0, 0.5);
		display: flex;
		align-items: center;
		justify-content: center;
		z-index: 9999;
}
.questionnaire-modal {
		width: 80%;
		max-height: 70%;
		background: #fff;
		border-radius: 16rpx;
		overflow: hidden;
}
.questionnaire-modal .modal-header {
		display: flex;
		justify-content: space-between;
		align-items: center;
		padding: 30rpx;
		border-bottom: 1rpx solid #eee;
}
.questionnaire-modal .modal-title {
		font-size: 32rpx;
		font-weight: bold;
}
.questionnaire-modal .modal-close {
		width: 56rpx;
		height: 56rpx;
		line-height: 56rpx;
		text-align: center;
		border-radius: 50%;
		font-size: 34rpx;
		color: #999;
		background: #f2f3f5;
		flex-shrink: 0;
	overflow: hidden;
}
.questionnaire-modal .modal-body {
		max-height: 70vh;
		padding: 20rpx;
}
.questionnaire-modal .questionnaire-item {
		padding: 24rpx;
		border-bottom: 1rpx solid #f0f0f0;
		display: flex;
		align-items: center;
		justify-content: space-between;
}
.questionnaire-modal .questionnaire-info {
		flex: 1;
		overflow: hidden;
}
.questionnaire-modal .questionnaire-title {
		font-size: 28rpx;
		color: #333;
		font-weight: bold;
}
.questionnaire-modal .questionnaire-content {
		font-size: 24rpx;
		color: #666;
		margin-top: 8rpx;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
}
.questionnaire-modal .questionnaire-arrow {
		width: 32rpx;
		height: 32rpx;
		margin-left: 20rpx;
		flex-shrink: 0;
}
.questionnaire-modal .questionnaire-right {
		display: flex;
		align-items: center;
		flex-shrink: 0;
}
.questionnaire-modal .questionnaire-new {
		width: 60rpx;
		height: 40rpx;
		margin-left: 12rpx;
}
.questionnaire-modal .questionnaire-status {
		display: inline-flex;
		align-items: center;
		margin-left: 10rpx;
}
.questionnaire-modal .status-tag {
		font-size: 20rpx;
		padding: 4rpx 12rpx;
		border-radius: 8rpx;
		white-space: nowrap;
}
.questionnaire-modal .tag-paused {
		background-color: #FFEBEE;
		color: #E53935;
}
.questionnaire-modal .tag-open {
		background-color: #E8F5E9;
		color: #43A047;
}
.questionnaire-modal .tag-permanent {
		background-color: #FFF8E1;
		color: #FF8F00;
}
.questionnaire-modal .empty-tip {
		text-align: center;
		padding: 60rpx;
		color: #999;
}

/* 顶部搜索栏 */
.search-header {
	padding: 20rpx 30rpx;
	background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
}
.search-input-box {
	display: flex;
	align-items: center;
	background: rgba(255, 255, 255, 0.95);
	border-radius: 40rpx;
	padding: 16rpx 30rpx;
	box-shadow: 0 4rpx 20rpx rgba(0, 0, 0, 0.1);
}
.search-icon {
	width: 36rpx;
	height: 36rpx;
	margin-right: 16rpx;
	opacity: 0.6;
}
.search-placeholder {
	font-size: 28rpx;
	color: #999;
	flex: 1;
}

/* 自定义导航栏 - 简约白 */
.custom-nav-bar {
	position: fixed;
	top: 0;
	left: 0;
	right: 0;
	z-index: 999;
	background: #ffffff;
}
.nav-content {
	height: 44px;
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding: 0 10px;
}
.nav-left {
	width: auto;
	min-width: 10px;
	display: flex;
	align-items: center;
	flex-shrink: 0;
}
.nav-switch-btn {
	padding: 6px 10px;
	background: #FBFB45;
	border: 1rpx solid #18181b;
	border-radius: 14px;
	display: flex;
	align-items: center;
	justify-content: center;
}
.nav-switch-text {
	font-size: 12px;
	color: #000000;
	font-weight: 500;
	line-height: 1.2;
	white-space: nowrap;
}
.nav-right {
	width: 100px;
}
.nav-search-box {
	flex: 1;
	height: 32px;
	background: #f5f5f5;
	border: 1rpx solid #dcdcdc;
	border-radius: 16px;
	display: flex;
	align-items: center;
	padding: 0 12px;
	margin-right: 10px;
}
.nav-search-icon {
	width: 16px;
	height: 16px;
	margin-right: 8px;
	opacity: 0.6;
}
.nav-search-text {
	font-size: 14px;
	color: #999;
}
/* highlight: 无数据时从 daily_recommend 回跳高亮 */
.highlight-flash {
  border: 2px solid #ff6b35 !important;
  border-radius: 12rpx;
  box-shadow: 0 0 16rpx rgba(255, 107, 53, 0.6);
  animation: highlightFlash 1s ease-in-out 4;
}
@keyframes highlightFlash {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.6; transform: scale(1.03); }
}.custom-nav-bar.theme-jieyuan {
  background: #FAF3E0;
}
.custom-nav-bar.theme-jieyuan .nav-switch-btn {
  background: rgba(226, 88, 132, 0.1);
  border-color: rgba(226, 88, 132, 0.25);
}
.custom-nav-bar.theme-jieyuan .nav-switch-text {
  color: #e25884;
}

/* ========== 活动横幅（数据源：知晓云 tableID 224660）========== */
/* Banner 与近期消息：同一个 flex 容器，两种版式只差容器方向
     is-merged  → 左右并排，主图占大头，状态卡贴右侧空白
     is-stacked → 上下堆叠，Banner 一整行，状态卡是一条横卡 */
.media-row {
	display: flex;
	margin-bottom: 24rpx;
}
.media-row.is-merged {
	flex-direction: row;
	align-items: stretch;
}
.media-row.is-stacked {
	flex-direction: column;
}
.media-main {
	flex: 1 1 0;
	min-width: 0;
	margin-bottom: 0;
}
/* 并排时主图去掉白卡内边距，让图片直接铺到圆角边（更干净，也少一圈边框） */
.media-row.is-merged .media-main {
	display: flex;
	position: relative;
	min-height: 300rpx;
	padding: 0;
	overflow: hidden;
	border-radius: 20rpx;
	box-shadow: 0 4rpx 18rpx rgba(0, 0, 0, 0.06);
}
/* 绝对定位铺满外层：高度跟着左侧卡片走，不依赖百分比高度
   （flex 子项只写了 min-height 时，子元素 height:100% 会算成 0，图片就白了） */
.media-row.is-merged .carousel {
	position: absolute;
	left: 0;
	top: 0;
	right: 0;
	bottom: 0;
	width: 100%;
	height: 100%;
	overflow: hidden;
	border-radius: 20rpx;
}
/* 并排时「只裁右边」的正确做法：
   官方 banner 是 560x260（比例 2.15），容器约 460x300（比例 1.53）。
   aspectFill 是居中裁的，左右各切 13%，左侧标题必然缺字 —— 平移再多只会切得更狠。
   解法是把图盒做宽到容器的 141%（≈300rpx 高 × 2.15 / 460rpx 宽）：
   此时图几乎 1:1 铺满这个宽盒（不再左右裁），再由外层 .carousel-crop 切掉右缘，
   等于「左边一点不动，右侧 30% 连同『更多资讯 / 官方店铺 / 点击前往』整块消失」。
   换更宽的图（如 1000x430）时左侧可能被切 3~4%，仍可接受；不要再用 transform 平移。 */
.media-row.is-merged .carousel-image {
	width: 141%;
	height: 100%;
	border-radius: 0;
}
.media-row.is-stacked .media-main {
	margin-bottom: 16rpx;
}

/* ---- 并排版：右侧窄卡 ---- */
/* 注意：小程序端写 `flex: 0 0 236rpx` 会被卡片文字撑开（min-width 默认 auto），
   结果和 Banner 挤成 1:1、图被 aspectFill 裁成方的。这里展开写 + 强制封顶。
   196→236rpx：原来标题/日期/两行倒计时挤在 172rpx 内宽里，标题第二行被裁一半、
   日期只剩「2026.12.16 - 202…」；加宽后内宽 208rpx，这些一行行能完整放下。 */
.recent-card.media-side {
	position: relative;
	flex-grow: 0;
	flex-shrink: 0;
	flex-basis: 236rpx;
	width: 236rpx;
	max-width: 236rpx;
	min-width: 0;
	box-sizing: border-box;
	overflow: hidden;
	min-height: 300rpx;
	margin: 0 0 0 14rpx;
	/* 右边多留 30rpx 给竖排圆点，日期行不至于贴到圆点上 */
	padding: 10rpx 30rpx 8rpx 12rpx;
	justify-content: center;
	border-radius: 20rpx;
	box-shadow: 0 4rpx 18rpx rgba(0, 0, 0, 0.05);
}
/* Banner 被关掉时状态卡自己占满整行（权重必须压过上面这条） */
.recent-card.media-side.is-solo {
	flex: 1;
	width: auto;
	margin-left: 0;
}
/* 窄栏字号整体降一档：236rpx 宽（内宽 208rpx），按「标签 / 标题两行 / 日期 /
   倒计时两行 / 看详情胶囊 / 圆点 / 逛店提示」七行排下来恰好等高于 300rpx 主图 */
.media-side .rc-badge {
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 3rpx 12rpx;
	margin-bottom: 8rpx;
	border-radius: 999rpx;
	/* 只给里面的 text 设了字号，外层 view 仍继承 16px 行高 —— 标签会被撑到 50rpx 高 */
	line-height: 1;
	font-size: 17rpx;
}
.media-side .rc-badge-text {
	font-size: 17rpx;
	line-height: 1;
	letter-spacing: 0;
}
/* 窄卡里的文字一律不许把卡片撑宽（小程序端 min-content 会把 196rpx 顶到 290+） */
.recent-card.media-side .rn-row,
.recent-card.media-side .rc-title,
.recent-card.media-side .rc-date,
.recent-card.media-side .rc-delta,
.recent-card.media-side .rc-cta,
.recent-card.media-side .rc-badge {
	max-width: 100%;
}
.media-side .rc-title {
	font-size: 24rpx;
	line-height: 1.28;
}
.media-side .rc-date {
	margin-top: 4rpx;
	font-size: 16rpx;
	line-height: 1.4;
	letter-spacing: 0;
}
.media-side .rc-delta {
	margin-top: 4rpx;
	/* 26rpx：「已开始 13 天」在 208rpx 内宽里刚好一行，仍明显大于正文 */
	font-size: 26rpx;
	line-height: 1.25;
	letter-spacing: 0;
}
.media-side .rc-cta {
	margin-top: 7rpx;
	padding: 4rpx 12rpx;
	border-radius: 999rpx;
	background-color: rgba(246, 84, 14, 0.08);
}
.media-side .rc-cta-text {
	font-size: 18rpx;
	line-height: 1.2;
}
/* 卡片底部的逛店提示：灰字 + 左箭头，视觉权重低于上面的「看其他活动」，
   但整行都能点，点它就等于点左边那张主图。 */
.rc-shop {
	margin-top: 6rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	max-width: 100%;
}
.rc-shop-arrow {
	margin-right: 6rpx;
	font-size: 20rpx;
	line-height: 1;
	color: #b6bac1;
}
.media-side .rc-shop-text {
	font-size: 19rpx;
	line-height: 1;
	/* 比副标题再深一档：19rpx 配 #8b9098 在纯白上偏虚，读着费劲 */
	color: #767c88;
}
.rc-shop .rc-chevron {
	border-top-color: #b6bac1;
	border-right-color: #b6bac1;
}
.rc-shop:active {
	opacity: 0.6;
}
.media-side .rc-chevron {
	width: 8rpx;
	height: 8rpx;
	margin-left: 4rpx;
	border-width: 2rpx;
}
.media-side .rn-row-sep {
	margin-top: 14rpx;
	padding-top: 14rpx;
}
/* 近期消息：多条活动（时间段公告）上下自动滚动 + 支持手动上下滑动（原生 swiper） */
.notice-swiper {
	width: 100%;
}
.notice-swiper-side {
	/* 高度按新字号实际内容算：标签(23)+标题两行(61)+日期(27)+倒计时(36)+副倒计时(26)+看详情(37)≈210；
	   卡片里下面还有一行逛店提示，250rpx 时内容垂直居中、上下留白均匀，整卡仍 300rpx 等高于主图 */
	height: 250rpx;
}
.notice-swiper-wide {
	height: 104rpx;
}
.notice-swiper .is-slide {
	height: 100%;
	justify-content: center;
	box-sizing: border-box;
	overflow: hidden;
}
/* 竖向 flex 默认 flex-shrink:1：标题两行 + 日期 + 两行倒计时 + 看详情 时，
   内容比 swiper 高几个 rpx 就会把标题第二行压扁裁掉（截图里的「标题被切一半」）。
   这里禁止压缩，内容真超高宁可露出一点也不能切字形 */
.notice-swiper .rn-row.is-slide > .rc-badge,
.notice-swiper .rn-row.is-slide > .rc-title,
.notice-swiper .rn-row.is-slide > .rc-date,
.notice-swiper .rn-row.is-slide > .rc-delta,
.notice-swiper .rn-row.is-slide > .rc-delta2,
.notice-swiper .rn-row.is-slide > .rc-cta {
	flex-shrink: 0;
}
.notice-swiper-side .rn-row.is-slide {
	align-items: center;
}
.notice-swiper-side .rc-title {
	width: 100%;
	text-align: center;
	display: -webkit-box;
	-webkit-box-orient: vertical;
	-webkit-line-clamp: 2;
	overflow: hidden;
	word-break: break-all;
}
.notice-swiper-side .rc-date {
	max-width: 100%;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}
.notice-swiper-side .rc-delta {
	margin-top: 4rpx;
	font-size: 26rpx;
	letter-spacing: 0;
	white-space: nowrap;
	max-width: 100%;
	overflow: hidden;
	text-overflow: ellipsis;
}
.notice-swiper-side .rc-delta2 {
	display: block;
	margin-top: 1rpx;
	font-size: 19rpx;
	line-height: 1.3;
	font-weight: 600;
	color: var(--ak-text-muted, #767c88);
	white-space: nowrap;
}
.notice-swiper-side .rc-cta {
	margin-top: 7rpx;
}
/* 卡右侧竖排翻动小圆点：仿原生 indicator-dots 的位置（竖向 swiper 的原生 dots
   在部分端不显示/位置怪，干脆自己画），当前项拉长成橙色小胶囊；点圆点直接切页。
   绝对定位在卡片最右边，不占中间文字排版的高度 */
.notice-dots {
	position: absolute;
	top: 50%;
	right: 2rpx;
	z-index: 2;
	transform: translateY(-50%);
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
}
.notice-dot-hit {
	display: flex;
	align-items: center;
	justify-content: center;
	width: 20rpx;
	height: 16rpx;
	flex-shrink: 0;
}
.notice-dot {
	width: 7rpx;
	height: 7rpx;
	border-radius: 999rpx;
	background-color: rgba(128, 133, 143, 0.34);
	transition: height 0.25s ease, background-color 0.25s ease;
}
.notice-dot.is-active {
	height: 16rpx;
	background-color: var(--ak-signal-accent, #f6540e);
}
.rw-delta2 {
	margin-top: 2rpx;
	font-size: 21rpx;
	line-height: 1.2;
	color: var(--ak-text-muted, #999);
	white-space: nowrap;
}
.notice-swiper-wide .rw-mid {
	overflow: hidden;
}
.notice-swiper-wide .rw-date {
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

/* ---- 横条版：整行一条卡片，左标签 / 中标题 / 右倒计时 ---- */
.recent-card.recent-wide {
	margin: 0 0 24rpx 0;
	padding: 22rpx 24rpx;
}
.rw-row {
	display: flex;
	flex-direction: row;
	align-items: center;
	width: 100%;
}
.rw-row-sep {
	margin-top: 18rpx;
	padding-top: 18rpx;
	border-top: 1rpx solid var(--ak-hairline, rgba(0, 0, 0, 0.06));
}
.rw-row .rc-badge {
	flex: 0 0 auto;
	margin: 0 16rpx 0 0;
	padding: 4rpx 14rpx;
	border-radius: 999rpx;
}
.rw-row .rc-badge-text {
	font-size: 19rpx;
}
.rw-mid {
	display: flex;
	flex-direction: column;
	flex: 1;
	min-width: 0;
}
.rw-title {
	font-size: 29rpx;
	font-weight: 600;
	line-height: 1.35;
	color: var(--ak-text-primary, #333);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}
.rw-date {
	margin-top: 6rpx;
	font-size: 22rpx;
	line-height: 1.3;
	color: var(--ak-text-muted, #999);
}
.rw-right {
	display: flex;
	flex-direction: column;
	align-items: flex-end;
	flex: 0 0 auto;
	margin-left: 16rpx;
}
.rw-delta {
	font-size: 34rpx;
	font-weight: 700;
	line-height: 1.15;
	color: var(--ak-text-primary, #333);
}
.rw-delta.is-hot {
	color: var(--ak-signal-accent, #f6540e);
}
.rw-delta.is-past {
	color: #ff7a00;
}
.rw-right .rc-cta {
	margin-top: 6rpx;
	padding: 0;
	background-color: transparent;
}
.rw-right .rc-cta-text {
	font-size: 21rpx;
}
.rw-right .rc-chevron {
	width: 10rpx;
	height: 10rpx;
	margin-left: 6rpx;
	border-width: 2rpx;
}
/* 近期消息：竖向居中的卡片（不是横向链接条）——标签在上，标题居中，
   日期一行，距离时间作为主体放大，底部一个小小的「去旗舰店」 */
.recent-card {
	display: flex;
	flex-direction: column;
	margin: 0 0 24rpx 0;
	padding: 28rpx 24rpx 24rpx;
	background-color: var(--ak-surface-panel, #fff);
	border: 1rpx solid var(--ak-hairline, transparent);
	border-radius: var(--ak-radius, 16rpx);
	box-shadow: 0 4rpx 16rpx rgba(0, 0, 0, 0.05);
}
.recent-card:active {
	background-color: var(--ak-surface-press, #f2f2f0);
}
.rn-row {
	display: flex;
	flex-direction: column;
	align-items: center;
	width: 100%;
}
.rn-row-sep {
	margin-top: 22rpx;
	padding-top: 22rpx;
	border-top: 1rpx solid var(--ak-hairline, rgba(0, 0, 0, 0.06));
}
.rc-badge {
	padding: 4rpx 16rpx;
	margin-bottom: 12rpx;
	border-radius: 6rpx;
}
.rc-badge-rep {
	background-color: rgba(245, 166, 35, 0.16);
}
.rc-badge-new {
	background-color: rgba(64, 158, 255, 0.16);
}
.rc-badge-act {
	background-color: rgba(246, 84, 14, 0.14);
}
.rc-badge-text {
	font-size: 20rpx;
	font-weight: 700;
	letter-spacing: 1rpx;
}
.rc-badge-rep .rc-badge-text {
	color: #b87400;
}
.rc-badge-new .rc-badge-text {
	color: #2b7bd6;
}
.rc-badge-act .rc-badge-text {
	color: #d14808;
}
.rc-title {
	display: block;
	font-size: 32rpx;
	font-weight: 600;
	line-height: 1.35;
	color: var(--ak-text-primary, #333);
	text-align: center;
}
.rc-date {
	display: block;
	margin-top: 8rpx;
	font-size: 24rpx;
	line-height: 1.4;
	color: var(--ak-text-muted, #999);
	text-align: center;
}
/* 距离时间才是这条消息的主体 */
.rc-delta {
	display: block;
	margin-top: 6rpx;
	font-size: 42rpx;
	font-weight: 700;
	line-height: 1.25;
	letter-spacing: 1rpx;
	color: var(--ak-text-primary, #333);
	text-align: center;
}
.rc-delta.is-hot {
	color: var(--ak-signal-accent, #f6540e);
}
/* 已经过去的活动：橙色比正文更跳，一眼能看出这条是过期消息 */
.rc-delta.is-past {
	color: #ff7a00;
}
.rc-sub {
	display: block;
	margin-top: 8rpx;
	font-size: 23rpx;
	line-height: 1.45;
	color: var(--ak-text-muted, #999);
	text-align: center;
}
.rc-cta {
	display: flex;
	align-items: center;
	justify-content: center;
	margin-top: 18rpx;
}
.rc-cta-text {
	font-size: 24rpx;
	color: var(--ak-signal-accent, #f6540e);
}
.rc-chevron {
	width: 12rpx;
	height: 12rpx;
	margin-left: 8rpx;
	border-top: 3rpx solid var(--ak-signal-accent, #f6540e);
	border-right: 3rpx solid var(--ak-signal-accent, #f6540e);
	transform: rotate(45deg);
}

/* ========== 工具箱：列表模式 ========== */
.tools-wrap.tools-list {
	display: flex;
	flex-direction: column;
}
.tools-list .tool-card {
	flex-direction: row;
	align-items: center;
	text-align: left;
	padding: 22rpx 24rpx;
	min-height: 0;
	min-width: 0;
	margin-bottom: 16rpx;
}
.tools-list .tool-card:last-child {
	margin-bottom: 0;
}
.tools-list .tool-icon-container {
	margin-bottom: 0;
	margin-right: 20rpx;
	width: 72rpx;
	height: 72rpx;
}
.tools-list .tool-icon {
	width: 44rpx;
	height: 44rpx;
}
.tools-list .tool-info {
	flex: 1;
	align-items: flex-start;
	justify-content: center;
	text-align: left;
	min-height: 0;
	min-width: 0;
}
.tools-list .tool-name {
	justify-content: flex-start;
	text-align: left;
	min-height: 0;
	margin-bottom: 4rpx;
	font-size: 28rpx;
}
.tools-list .tool-desc {
	text-align: left;
	max-width: 100%;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}
/* 列表 / 极简用的右侧箭头（宫格模式隐藏）*/
.tool-chevron {
	flex-shrink: 0;
	width: 14rpx;
	height: 14rpx;
	margin-left: 12rpx;
	border-top: 3rpx solid var(--ak-text-muted, #c4c4c4);
	border-right: 3rpx solid var(--ak-text-muted, #c4c4c4);
	transform: rotate(45deg);
}
.tools-grid .tool-chevron {
	display: none;
}

/* ========== 工具箱：极简模式 ========== */
.tools-wrap.tools-minimal {
	display: flex;
	flex-direction: column;
}
.tools-core-grid {
	display: grid;
	grid-template-columns: 1fr 1fr;
	gap: 20rpx;
	margin-bottom: 18rpx;
}
.core-card {
	min-height: 176rpx;
}
.tool-icon-container.core {
	width: 88rpx;
	height: 88rpx;
	margin-bottom: 18rpx;
}
.tool-icon.core {
	width: 52rpx;
	height: 52rpx;
}
.tool-info.core {
	min-height: 0;
}
.tool-name.core {
	font-size: 29rpx;
}
.tool-desc.core {
	font-size: 22rpx;
	color: var(--ak-text-muted, #999);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	max-width: 100%;
}
.pinned-empty {
	margin-bottom: 18rpx;
	padding: 26rpx 24rpx;
	text-align: center;
	background-color: var(--ak-surface-muted, #f8f8f8);
	border-radius: var(--ak-radius, 16rpx);
}
.pinned-empty-text {
	font-size: 24rpx;
	line-height: 1.6;
	color: var(--ak-text-muted, #999);
}

/* 二级收纳组（手机文件夹观感）*/
.nested-folder {
	border: 1rpx solid var(--ak-hairline, #e8e8e8);
	border-radius: var(--ak-radius, 16rpx);
	background-color: var(--ak-surface-panel, #fff);
	overflow: hidden;
}
.nested-head {
	display: flex;
	align-items: center;
	padding: 22rpx 24rpx;
}
.nested-head:active {
	background-color: var(--ak-surface-press, #f2f2f0);
}
/* 文件夹图标：CSS 绘制（上沿小舌头 + 主体）*/
.nested-folder-ic {
	flex-shrink: 0;
	position: relative;
	width: 60rpx;
	height: 46rpx;
	margin-right: 18rpx;
	border-radius: 8rpx;
	background-color: var(--ak-color-primary, #4aabea);
}
.nested-folder-ic::before {
	content: '';
	position: absolute;
	left: 6rpx;
	top: -10rpx;
	width: 26rpx;
	height: 12rpx;
	border-radius: 6rpx 6rpx 0 0;
	background-color: var(--ak-color-primary, #4aabea);
}
.nested-head-info {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
}
.nested-head-title {
	font-size: 28rpx;
	font-weight: 700;
	line-height: 1.4;
	color: var(--ak-text-primary, #333);
}
.nested-head-sub {
	margin-top: 2rpx;
	font-size: 22rpx;
	line-height: 1.4;
	color: var(--ak-text-muted, #999);
}
.nested-chev {
	flex-shrink: 0;
	width: 16rpx;
	height: 16rpx;
	border-right: 3rpx solid var(--ak-text-muted, #bbb);
	border-bottom: 3rpx solid var(--ak-text-muted, #bbb);
	transition: transform 0.22s;
}
.nested-chev.is-down {
	transform: rotate(45deg);
	margin-top: -6rpx;
}
.nested-chev.is-up {
	transform: rotate(-135deg);
	margin-top: 6rpx;
}
.nested-body {
	padding: 8rpx 0;
	border-top: 1rpx solid var(--ak-hairline-soft, #f0f0f0);
}
.nested-item {
	display: flex;
	align-items: center;
	padding: 20rpx 24rpx;
}
.nested-item:active {
	background-color: var(--ak-surface-press, #f2f2f0);
}
.nested-item-icon {
	flex-shrink: 0;
	width: 40rpx;
	height: 40rpx;
	margin-right: 18rpx;
}
.nested-item-info {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
}
.nested-item-name {
	font-size: 26rpx;
	line-height: 1.4;
	color: var(--ak-text-primary, #333);
}
.nested-item-desc {
	margin-top: 2rpx;
	font-size: 21rpx;
	line-height: 1.4;
	color: var(--ak-text-muted, #999);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

/* ========== 编辑模式：核心 / 收纳 切换 ========== */
.pin-btn {
	margin-top: 12rpx;
	padding: 8rpx 18rpx;
	align-self: center;
	border: 1rpx solid var(--ak-hairline, #dcdcdc);
	border-radius: 6rpx;
	background-color: transparent;
}
.pin-btn.is-pinned {
	border-color: var(--ak-color-primary, #4aabea);
	background-color: var(--ak-color-primary, #4aabea);
}
.pin-text {
	font-size: 22rpx;
	line-height: 1.4;
	color: var(--ak-text-secondary, #666);
}
.pin-btn.is-pinned .pin-text {
	color: #fff;
}


/* ==========================================================================
   工具箱 · 排版微调   2026-10-08
   —— 仅调整间距 / 对齐 / 行高 / 定位。
      不涉及任何颜色、阴影、圆角、图标底板，各主题外观保持不变。
   ========================================================================== */

/* 1. 宫格：行高统一
      原先每行高度随该行描述行数浮动（实测 134 / 150 / 135px 三种），
      整片参差；改为等分行高后各列对齐。 */
.tools-wrap.tools-grid {
	grid-auto-rows: 1fr;
}

/* 2. 行高统一后，内容较少的卡片会贴顶、底部空一块，改为垂直居中 */
.tools-wrap.tools-grid .tool-card,
.tools-core-grid .core-card {
	justify-content: center;
}

/* 3. NEW 角标已经直接挂在 .tool-card 上（模板层改的），这里只把极简模式
      的角标缩小一点：core-card 更窄，52rpx 的胶囊会压到标题。 */
.tools-minimal .new-badge {
	top: 6rpx;
	right: 6rpx;
	padding: 1rpx 8rpx;
}
.tools-minimal .new-badge-text {
	font-size: 15rpx;
}

/* 4. 修复极简模式核心网格横向溢出
      .tool-desc.core 是 white-space:nowrap，会把 1fr 轨道的 auto 最小值
      撑到最长描述文字的宽度，实测两列轨道变成 171rpx / 174rpx（应为 156.5rpx），
      整个核心网格宽于区段右边界、描述文字被挤出卡片外。
      补 min-width:0 让轨道按 1fr 正常分配，描述文字则按它自身已有的
      overflow:hidden + text-overflow:ellipsis 截断（这正是原作者的写法）。
      项目内已有同样处理：ak-theme.css 中 .container.theme-ark .tool-card{min-width:0} */
.tools-core-grid > .core-card {
	min-width: 0;
}

/* ========== 首屏骨架（公告 / Banner） ==========
   目的只有一个：内容到达前先把位置占住，避免「白一下 → 下面整体被顶开」的跳变。
   骨架尺寸必须等于最终尺寸，否则占位本身又制造一次位移。
   扫光用 background-position 平移，比 transform 更稳（小程序端 transform 动画
   在部分机型的原生层上会丢帧）。 */
.sk-block,
.sk-media,
.sk-side {
	--sk-base: #e8eaee;
	--sk-hi: #f3f4f7;
	background: linear-gradient(90deg, var(--sk-base) 25%, var(--sk-hi) 37%, var(--sk-base) 63%);
	background-size: 400% 100%;
	animation: sk-shimmer 1.4s ease-in-out infinite;
	border-radius: 8rpx;
}
.container.theme-ark .sk-block,
.container.theme-ark .sk-media,
.container.theme-ark .sk-side { --sk-base: #262a2e; --sk-hi: #31363b; }
.container.theme-ak .sk-block,
.container.theme-ak .sk-media,
.container.theme-ak .sk-side { --sk-base: #eceae7; --sk-hi: #e0ded9; }
.container.theme-jieyuan .sk-block,
.container.theme-jieyuan .sk-media,
.container.theme-jieyuan .sk-side { --sk-base: #f7eef3; --sk-hi: #efe3ea; }

/* 侧栏占位块：沿用窄卡的真实尺寸（196rpx × ≥300rpx），只把白卡外观换成扫光 */
.media-row.is-merged .recent-card.sk-side {
	border: none;
	box-shadow: none;
	border-radius: 20rpx;
}
@keyframes sk-shimmer {
	0% { background-position: 100% 50%; }
	100% { background-position: 0 50%; }
}

/* 公告骨架：结构照抄真公告卡 —— 图标 + 标题 + 滚动条 + 两行正文 */
.sk-notice-head { display: flex; align-items: center; }
.sk-sq { width: 32rpx; height: 32rpx; border-radius: 8rpx; }
.sk-title { width: 96rpx; height: 26rpx; margin-left: 12rpx; border-radius: 6rpx; }
.sk-bar { width: 100%; height: 56rpx; margin-top: 20rpx; border-radius: 10rpx; }
.sk-line { height: 26rpx; margin-top: 16rpx; border-radius: 6rpx; }

/* Banner 骨架：静态版与真图同高 300rpx；遮罩版绝对定位盖住 swiper */
.sk-media {
	width: 100%;
	height: 300rpx;
	border-radius: 12rpx;
}
.sk-media.is-mask {
	position: absolute;
	left: 20rpx;
	right: 20rpx;
	top: 20rpx;
	bottom: 20rpx;
	width: auto;
	height: auto;
	z-index: 3;
	pointer-events: none;
}
/* 并排版主图没有内边距、且被绝对定位铺满，遮罩得贴边 */
.media-row.is-merged .sk-media.is-mask {
	left: 0;
	right: 0;
	top: 0;
	bottom: 0;
	border-radius: 20rpx;
}
</style>
