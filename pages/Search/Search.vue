<template>

			<view :class="['container', 'theme-' + themeMode]">
		<!-- 搜索区域 -->
		<!-- 双栏查询：左干员 / 右盒号，各查各的，互不覆盖 -->
		<view class="search-section" :class="{ 'collapsed': toolbarCollapsed }">
			<view class="search-toolbar">
				<view class="pane-tabs">
					<text class="pane-tab" :class="{ active: mobilePane === 'character' }" @click="switchPane('character')">按干员名查询盒号</text>
					<text class="pane-tab" :class="{ active: mobilePane === 'box' }" @click="switchPane('box')">按盒号查询干员</text>
				</view>
				<text class="toolbar-hint">左右两栏可同时查询，结果各自保留</text>
				<view class="toolbar-ocr-btn" @click="openPassScan">
					<image class="toolbar-ocr-ic" src="/static/pass_scan/ic_ocr.png" mode="aspectFit" />
					<text class="toolbar-ocr-t">识卡</text>
				</view>
				<button class="advanced-filter-btn" @click="openAdvancedFilter">筛选</button>
			</view>

			<!-- 我的收藏筛选：直接放在外面，不藏进高级筛选 -->
			<view class="fav-quick-row search-fav-row" v-if="!toolbarCollapsed">
				<text class="fav-quick-title">我的收藏：</text>
				<view class="fav-quick-chip" :class="{ on: filterFavBox }" @click="toggleFavBoxFilter">
					<ak-icon class="fav-quick-check" :name="filterFavBox ? 'check' : 'circle'" size="24" />
					<text class="fav-quick-label">仅看收藏盒号</text>
				</view>
				<view class="fav-quick-chip" :class="{ on: filterFavChar }" @click="toggleFavCharFilter">
					<ak-icon class="fav-quick-check" :name="filterFavChar ? 'check' : 'circle'" size="24" />
					<text class="fav-quick-label">仅看收藏干员</text>
				</view>
			</view>

			<!-- 查询记录：本地保存最近 7 天，任何用户都能用 -->
			<view class="search-history-row" v-if="searchHistory.length && !toolbarCollapsed">
				<text class="search-history-title">最近查询：</text>
				<scroll-view class="search-history-scroll" scroll-x :show-scrollbar="false">
					<view class="search-history-chips">
						<view class="search-history-chip" v-for="(h, hi) in searchHistory" :key="hi" @click="useSearchHistory(h)">
							<text class="search-history-type">{{ h.type === 'box' ? '盒号' : '干员' }}</text>
							<text class="search-history-q">{{ h.q }}</text>
						</view>
					</view>
				</scroll-view>
				<text class="search-history-clear" @click="clearSearchHistory">清空</text>
			</view>

			<view class="search-grid">
				<view class="search-pane" v-show="wideLayout || mobilePane === 'character'">
					<view class="pane-head">
						<text class="pane-title">干员查询</text>
						<text class="pane-sub">按干员名查所在盒号</text>
					</view>

					<view class="pane-search">
						<!-- 输入框和建议列表放进同一个 wrap：下拉 left/right:0 就等于输入框宽度，
						     不会再铺满整行把右边那颗「查询」盖住（原来错位就是这么来的） -->
						<view class="input-wrap">
							<view class="search-input-container" :class="{ 'focus': charSuggesting }">
								<image class="search-icon" src="/static/search-icon.png"></image>
								<input
									class="search-input"
									:value="charQuery"
									placeholder="输入干员名，如：阿米娅"
									confirm-type="search"
									@confirm="searchCharacter"
									@focus="onFieldFocus('character')"
									@input="onFieldInput('character', $event)"
								/>
							</view>
							<view class="suggestions-dropdown" v-if="charSuggesting">
								<scroll-view class="suggestions-list" scroll-y>
									<view
										class="suggestion-item"
										v-for="(suggestion, index) in displayedSuggestions"
										:key="index"
										@click="selectSuggestion(suggestion)"
									>
										<view class="suggestion-content">
											<text class="suggestion-name">{{ suggestion.name }}</text>
											<view class="suggestion-tags">
												<text v-if="suggestion.englishname" class="suggestion-tag english">英文名</text>
												<text v-if="suggestion.japanesename" class="suggestion-tag japanese">日文名</text>
												<text v-if="suggestion.searchword && suggestion.searchword.length > 0" class="suggestion-tag nickname">外号</text>
											</view>
										</view>
										<text class="suggestion-type">{{ getSuggestionTypeText(suggestion.type) }}</text>
									</view>
									<view class="load-more" v-if="hasMoreSuggestions" @click="loadMoreSuggestions">
										<text class="load-more-text">加载更多</text>
									</view>
								</scroll-view>
								<!-- 查询键在下拉打开时收起了，这里补一个等价入口，顺带把关键词亮出来 -->
								<view class="suggestions-footer" v-if="charQuery" @click="searchCharacter">
									<text class="suggestions-footer-text">搜索「{{ charQuery }}」</text>
								</view>
							</view>
						</view>
						<!-- 下拉打开时收起查询键：原来它被下拉框压住半截，看着就是「错位」 -->
						<button class="search-btn field-btn" v-if="!charSuggesting" @click="searchCharacter">查询</button>
						<view class="suggestions-mask" v-if="showSearchSuggestions && activeField === 'character'" @click="hideSuggestions"></view>
					</view>

					<view class="pane-tips" v-if="hasEnabledSearchModes">
						<text class="search-tip-text">已启用:
							<text v-if="enableEnglishSearch" class="search-tag">英文搜索</text>
							<text v-if="enableJapaneseSearch" class="search-tag">日文搜索</text>
							<text v-if="enableNicknameSearch" class="search-tag">外号搜索</text>
						</text>
					</view>

					<view class="pane-body">
						<view
							class="result-item box-card"
							v-for="(result, index) in charResults"
							:key="'c' + index"
						>

					<!-- 角色信息头部 -->
					<view class="character-card-header">
						<view class="character-avatar-container">
							<image 
								class="character-avatar-large" 
								:src="imgSrc(pAvatar(result))" 
								mode="aspectFit" 
								@error="onAvatarError(index)"
							></image>
							<image 
								v-if="result.hotcharacter" 
								class="hot-character-icon" 
								src="/static/hot.png" 
								mode="aspectFit"
							></image>
						</view>
						<view class="character-info-main">
							<view class="character-name-row">
								<text class="character-name-main">{{ result.name || result.characterName }}</text>
								<view class="character-name-actions">
									<view
										v-if="hasPassportArt(result.characterName)"
										class="char-passport-btn"
										@click.stop="openPassportPreviewForChar(result)"
									>
										<text class="char-passport-t">查看卡面</text>
									</view>
									<view
										class="char-fav-btn"
										:class="{ favorited: isFavoriteCharacter(result.characterName) }"
										@click.stop="toggleFavoriteCharacter(result.characterName)"
									>
										<ak-icon :name="isFavoriteCharacter(result.characterName) ? 'star' : 'star-outline'" :tone="isFavoriteCharacter(result.characterName) ? 'white' : 'default'" size="22" /><text class="ak-text-gap">{{ isFavoriteCharacter(result.characterName) ? '已收藏' : '收藏' }}</text>
									</view>
								</view>
							</view>
							<text v-if="result.nolyELITE1" class="elite-tag">仅精一</text>
							<text class="match-type" v-if="result.matchType && result.matchType !== 'chinese'">
								通过{{ getMatchTypeText(result.matchType) }}匹配
							</text>
						</view>
					</view>
					
					<!-- 所在盒号标签列表 -->
					<view class="box-tags-section">
						<text class="section-label">出现在以下盒号中（共 {{ result.boxIds.length }} 盒）：</text>
						<view class="box-tags-list">
							<view 
								class="box-tag"
								v-for="(boxId, boxIndex) in result.boxIds" 
								:key="boxIndex"
								@click="showBoxDetail(boxId, result.boxIds)"
							>
								<text class="box-tag-text">{{ boxId }}</text>
								<text class="box-tag-arrow">▶</text>
							</view>
						</view>
					</view>
											</view>

						<view class="pane-state" v-if="charSearched && charResults.length === 0">
							<image class="empty-icon" src="/static/empty-icon.png"></image>
							<text class="empty-text">未找到相关干员</text>
							<text class="empty-tip" v-if="hasEnabledSearchModes">尝试调整搜索词或检查设置中的搜索选项</text>
						</view>
						<view class="pane-state idle" v-else-if="!charSearched">
							<text class="pane-state-text">输入干员名，查它出现在哪些盒号里</text>
						</view>
					</view>
				</view>

				<!-- 右栏：盒号 → 干员 -->
				<view class="search-pane" v-show="wideLayout || mobilePane === 'box'">
					<view class="pane-head">
						<text class="pane-title">盒号查询</text>
						<text class="pane-sub">按盒号查盒内干员</text>
					</view>

					<view class="pane-search">
						<view class="input-wrap">
							<view class="search-input-container" :class="{ 'focus': boxSuggesting }">
								<text class="search-prefix">No.</text>
								<input
									class="search-input"
									type="text"
									:value="boxQuery"
									placeholder="输入盒号，如：1、1.0、音律联觉"
									confirm-type="search"
									@confirm="searchBox"
									@focus="onFieldFocus('box')"
									@input="onFieldInput('box', $event)"
								/>
							</view>
							<view class="suggestions-dropdown" v-if="boxSuggesting">
								<scroll-view class="suggestions-list" scroll-y>
									<view
										class="suggestion-item"
										v-for="(suggestion, index) in displayedSuggestions"
										:key="index"
										@click="selectSuggestion(suggestion)"
									>
										<view class="suggestion-content">
											<text class="suggestion-name">{{ suggestion.name }}</text>
											<view class="suggestion-tags">
												<text class="suggestion-tag" :class="getBoxTypeClass(suggestion.boxType)">{{ getBoxTypeText(suggestion.boxType) }}</text>
											</view>
										</view>
										<text class="suggestion-type">{{ getSuggestionTypeText(suggestion.type) }}</text>
									</view>
									<view class="load-more" v-if="hasMoreSuggestions" @click="loadMoreSuggestions">
										<text class="load-more-text">加载更多</text>
									</view>
								</scroll-view>
								<view class="suggestions-footer" v-if="boxQuery" @click="searchBox">
									<text class="suggestions-footer-text">搜索「{{ boxQuery }}」</text>
								</view>
							</view>
						</view>
						<view class="scan-btn-icon" v-if="!boxSuggesting" @click="startScan">
							<image class="scan-btn-icon-img" src="/static/scan-barcode.png" mode="aspectFit"></image>
						</view>
						<button class="search-btn field-btn" v-if="!boxSuggesting" @click="searchBox">查询</button>
						<view class="suggestions-mask" v-if="showSearchSuggestions && activeField === 'box'" @click="hideSuggestions"></view>
					</view>

					<view class="pane-body">
						<view
							class="result-item box-card"
							v-for="(result, index) in boxResults"
							:key="'b' + index"
						>

					<!-- 卡片头部：盒号标题 -->
					<view class="box-card-header">
						<view class="box-card-header-left">
							<text class="box-card-title">{{ result.boxId }}</text>
							<view class="box-face-btn" @click.stop="openBoxPassport(result.boxId, result.boxType)">
								<view class="box-face-icon"></view>
								<text class="box-face-btn-t">本盒卡面</text>
							</view>
						</view>
						<view class="box-card-header-right">
							<view
								class="box-fav-btn"
								:class="{ favorited: isFavorite(result.boxId) }"
								@click.stop="toggleFavorite(result.boxId)"
							>
								<ak-icon :name="isFavorite(result.boxId) ? 'star' : 'star-outline'" :tone="isFavorite(result.boxId) ? 'white' : 'default'" size="22" /><text class="ak-text-gap">{{ isFavorite(result.boxId) ? '已收藏' : '收藏' }}</text>
							</view>
							<view class="box-fix-btn" @click.stop="goToBoxFeedback(result.boxId)">纠错</view>
							<text class="box-card-type" :class="getBoxTypeClass(result.boxType)">
								{{ getBoxTypeText(result.boxType) }}
							</text>
						</view>
					</view>
					
					<!-- 官方图片 -->
					<view class="box-image-section" v-if="result.Box_ImageUrl">
						<view 
							class="box-image-wrapper"
							:class="{ 'expanded': result.isImageExpanded }"
							@click="previewBoxImage(result.Box_ImageUrl)"
						>
							<image 
								class="box-official-image" 
								:src="imgSrc(result.Box_ImageUrl)" 
								mode="widthFix"
								@error="onBoxImageError(result.boxId)"
								@load="onBoxImageLoad(result, $event)"
							></image>
							<view class="image-preview-hint">
								<view class="preview-hint-text ak-row"><ak-icon name="search" size="24" tone="white" /><text>点击查看大图</text></view>
							</view>
						</view>
						<!-- 展开/收起按钮 -->
						<view 
							class="image-expand-btn"
							v-if="result.showExpandBtn"
							@click.stop="toggleImageExpand(result)"
						>
							<text class="expand-icon">{{ result.isImageExpanded ? '▲' : '▼' }}</text>
							<text class="expand-text">{{ result.isImageExpanded ? '收起' : '展开' }}</text>
						</view>
					</view>
					
					<!-- 基本信息网格 -->
					<view class="box-info-grid">
						<view class="info-item">
							<text class="info-label">首发日期</text>
							<text class="info-value">{{ formatDate(result.release_date) }}</text>
						</view>
						<view class="info-item">
							<text class="info-label">价格</text>
							<text class="info-value">{{ result.retail_price || '未知' }}</text>
						</view>
						<view class="info-item">
							<text class="info-label">类型</text>
							<text class="info-value">{{ result.type === true || result.type === 'true' ? '盲抽' : '单领' }}</text>
						</view>
						<view class="info-item replicate-section">
							<text class="info-label">复刻记录</text>
							<view class="replicate-list" v-if="getReplicateRecords(result).length">
								<text class="replicate-line" v-for="(rec, rIdx) in getReplicateRecords(result)" :key="rIdx">{{ rec }}</text>
							</view>
							<text class="replicate-line-empty" v-else>暂无记录</text>
						</view>
					</view>
					
					<!-- 干员网格（更小尺寸） -->
					<view class="characters-grid-compact">
						<view 
							class="character-item-compact" 
							v-for="(character, charIndex) in result.characters" 
							:key="charIndex"
							@click="onCharacterInBoxClick(character.name, result.boxId)"
						>
							<view class="character-avatar-wrap">
								<image 
									class="character-avatar-compact" 
									:src="imgSrc(pAvatar(character))" 
									mode="aspectFit"
									@error="onAvatarListError(index, charIndex)"
								></image>
								<image 
									v-if="character.hotcharacter" 
									class="hot-character-icon" 
									src="/static/hot.png" 
									mode="aspectFit"
								></image>
								<!-- 收藏状态指示器 -->
								<view 
									class="favorite-indicator" @click.stop="toggleFavoriteCharacterDirectly(character.name)" 
									:class="isFavoriteCharacter(character.name) ? 'favorited' : ''"
								>
									<ak-icon :name="isFavoriteCharacter(character.name) ? 'star' : 'star-outline'" :tone="isFavoriteCharacter(character.name) ? 'white' : 'default'" size="18" />
								</view>
							</view>
							<view class="character-info-compact">
								<text class="character-name-compact">{{ character.name }}</text>
								<text v-if="character.nolyELITE1" class="elite-tag-compact">仅精一</text>
								<view v-if="supportsPassportPreview(result.boxType) && hasPassportArt(character.name)" class="char-card-link" @click.stop="openPassportPreview(character.name, result.boxId)">
									<text class="char-card-link-t">通行证卡面 ›</text>
								</view>
							</view>
						</view>
					</view>
						</view>

						<view class="pane-state" v-if="boxSearched && boxResults.length === 0">
							<image class="empty-icon" src="/static/empty-icon.png"></image>
							<text class="empty-text">未找到该盒号</text>
							<text class="empty-tip">确认盒号是否正确，或直接扫码</text>
						</view>
						<view class="pane-state idle" v-else-if="!boxSearched">
							<text class="pane-state-text">输入盒号或扫码，查这一盒里有哪些干员</text>
						</view>
					</view>
				</view>
			</view>

		</view>

		<!-- 数据状态显示 -->
		<view class="data-status" v-if="dataStatusMessage">
			<view class="data-status-main">
				<text class="status-text">{{ dataStatusMessage }}</text>
				<view class="data-status-actions">
					<button v-if="dataStatusMessage && (dataStatusMessage.includes('失败') || dataStatusMessage.includes('错误'))" 
							class="update-btn small" @click="downloadData">重试下载</button>
				</view>
			</view>
			
			<view class="data-details" v-if="localUpdateTime || cloudUpdateTime || currentVersion">
				<text class="data-detail-item" v-if="localUpdateTime">本地上次更新: {{ localUpdateTime }}</text>
				<text class="data-detail-item" v-if="cloudUpdateTime">云端最新更新: {{ formatCloudTime(cloudUpdateTime) }}</text>
				<text class="data-detail-item" v-if="characterData.length > 0">当前数据: {{ characterData.length }} 个盒号</text>
				<text class="data-detail-item" v-if="currentVersion">数据版本: {{ currentVersion }}</text>
			</view>
		</view>
		
		<!-- 更新数据按钮 -->
		<view class="update-section">
			<button class="update-btn" @click="downloadData">更新干员数据</button>
		</view>
		
		<!-- ============= 新增：高级筛选模态框 ============= -->
		<view class="advanced-filter-modal" v-if="showAdvancedFilter" @tap="closeAdvancedFilter">
			<view class="modal-content" id="afm-card" @tap.stop>
				<view class="modal-header" id="afm-header">
					<text class="modal-title">高级筛选</text>
					<button class="close-btn" @click="closeAdvancedFilter">×</button>
				</view>
				<scroll-view class="modal-body" id="afm-body" scroll-y :style="filterBodyHeight ? { height: filterBodyHeight + 'px' } : ''">
					<view class="filter-scroll-inner">
					<!-- 盒类型筛选下拉框 -->
					<view class="filter-group">
						<text class="filter-group-title">单盒类型</text>
						<view class="date-pickers">
					<picker 
						class="filter-picker" 
						@change="onFilterChange" 
						:value="filterIndex" 
						:range="filterOptions"
					>
						<view class="picker-text">{{ filterOptions[filterIndex] }}</view>
						<!-- 新增：高级筛选按钮 -->
						
						
					</picker>
					</view>
					</view>
					<!-- 发布时间筛选 -->
					<view class="filter-group">
						<text class="filter-group-title">发布时间</text>
						<view class="date-pickers">
							<picker class="date-picker" :range="yearOptions" @change="onYearChange" :value="filterYearIndex">
								<view class="picker-text">{{ filterYearText }}</view>
							</picker>
							<picker class="date-picker" :range="monthOptions" @change="onMonthChange" :value="filterMonthIndex">
								<view class="picker-text">{{ filterMonthText }}</view>
							</picker>
							<picker class="date-picker" :range="dayOptions" @change="onDayChange" :value="filterDayIndex">
								<view class="picker-text">{{ filterDayText }}</view>
							</picker>
						</view>
					</view>
					
					<!-- 复刻状态筛选 -->
					<view class="filter-group">
						<text class="filter-group-title">复刻状态</text>
						<view class="radio-group">
							<label class="radio-label" @click="filterReplicate = ''">
								<text class="radio" :class="{ active: filterReplicate === '' }">●</text>
								<text>全部</text>
							</label>
							<label class="radio-label" @click="filterReplicate = 'true'">
								<text class="radio" :class="{ active: filterReplicate === 'true' }">●</text>
								<text>有复刻</text>
							</label>
							<label class="radio-label" @click="filterReplicate = 'false'">
								<text class="radio" :class="{ active: filterReplicate === 'false' }">●</text>
								<text>无复刻</text>
							</label>
						</view>
					</view>
					
					<!-- 盲抽/单领筛选 -->
					<view class="filter-group">
						<text class="filter-group-title">盲抽/单领</text>
						<view class="radio-group">
							<label class="radio-label" @click="filterType = ''">
								<text class="radio" :class="{ active: filterType === '' }">●</text>
								<text>全部</text>
							</label>
							<label class="radio-label" @click="filterType = 'true'">
								<text class="radio" :class="{ active: filterType === 'true' }">●</text>
								<text>盲抽</text>
							</label>
							<label class="radio-label" @click="filterType = 'false'">
								<text class="radio" :class="{ active: filterType === 'false' }">●</text>
								<text>单领/赠品</text>
							</label>
						</view>
					</view>
					<!-- 干员属性筛选（PRTS 维度，默认折叠） -->
					<view class="filter-group">
						<view class="facet-toggle" @click="toggleFacetPanel">
							<text class="filter-group-title">干员属性</text>
							<view class="facet-toggle-right">
								<text class="facet-count" v-if="facetCount()">{{ facetCount() }} 项</text>
								<text class="facet-arrow" :class="{ open: facetExpanded }">›</text>
							</view>
						</view>
						<view class="facet-panel" v-if="facetExpanded">
							<view class="facet-summary">
								<text class="facet-summary-text">{{ facetSummaryText() }}</text>
								<text class="facet-summary-clear" v-if="facetCount()" @click.stop="clearAllFacets">清空</text>
							</view>
							<view class="facet-group" v-for="g in facetGroups" :key="g.key">
								<view class="facet-group-head">
									<text class="facet-group-title">{{ g.label }}</text>
									<view class="facet-ops">
										<text class="facet-op" @click.stop="selectAllFacet(g.key)">全选</text>
										<text class="facet-op" v-if="charFacets[g.key].length" @click.stop="clearFacet(g.key)">清除</text>
									</view>
								</view>
								<view class="facet-chips">
									<text
										class="facet-chip"
										v-for="opt in facetOptions(g.key)"
										:key="g.key + opt"
										:class="{ active: charFacets[g.key].indexOf(opt) >= 0 }"
										@click.stop="toggleFacet(g.key, opt)"
									>{{ facetOptionLabel(g.key, opt) }}</text>
								</view>
							</view>
							<text class="facet-tip">不同分组同时满足，同组多选为任一满足；选一项即生效，只展示符合属性的干员。</text>
						</view>
					</view>
					</view>
				</scroll-view>
				<view class="modal-footer" id="afm-footer">
					<text class="footer-facet-hint" v-if="facetCount()">{{ facetSummaryText() }}</text>
					<button class="reset-btn" @click="resetAdvancedFilter">重置</button>
					<button class="cancel-btn" @click="closeAdvancedFilter">取消</button>
					<button class="confirm-btn" @click="applyAdvancedFilter">确定</button>
				</view>
			</view>
		</view>
		
		<!-- 盒号选择模态框 -->
		<view class="image-modal" v-if="showBoxSelectionModal" @tap="hideBoxSelectionModal">
			<view class="image-modal-content" @tap.stop>
				<view class="image-modal-header">
					<text class="image-modal-title">{{ modalTitle }}</text>
					<button class="close-btn" @click="hideBoxSelectionModal">×</button>
				</view>
				<scroll-view class="image-container" scroll-y>
					<view class="box-selection-list">
						<view 
							class="box-selection-item" 
							v-for="box in modalBoxList" 
							:key="box.boxId"
							@click="selectBox(box.boxId)"
						>
							<view class="box-selection-header">
								<view class="box-selection-left">
									<text class="box-selection-id">盒号 {{ box.boxId }}</text>
									<text class="box-selection-type" :class="getBoxTypeClass(box.boxType)">{{ getBoxTypeText(box.boxType) }}</text>
								</view>
								<button 
									class="favorite-btn-small" 
									:class="isFavorite(box.boxId) ? 'favorited' : ''"
									@click.stop="toggleFavorite(box.boxId)"
								>
									<ak-icon :name="isFavorite(box.boxId) ? 'star' : 'star-outline'" :tone="isFavorite(box.boxId) ? 'white' : 'default'" size="26" />
								</button>
							</view>
							<view class="box-selection-characters">
								<text class="box-selection-character" v-for="char in box.characters" :key="char.name">
									{{ char.name }}
								</text>
							</view>
						</view>
					</view>
				</scroll-view>
				<view class="image-modal-footer">
					<text class="image-tip">请选择要查看的盒号</text>
				</view>
			</view>
		</view>
		
		<!-- 盒内干员收藏模态框 -->
		<view class="image-modal" v-if="showBoxCharactersModal" @tap="hideBoxCharactersModal">
			<view class="image-modal-content" @tap.stop>
				<view class="image-modal-header">
					<text class="image-modal-title">收藏盒号 {{ currentBoxId }} 内的干员</text>
					<button class="close-btn" @click="hideBoxCharactersModal">×</button>
				</view>
				<scroll-view class="image-container" scroll-y>
					<view class="box-characters-list">
						<view 
							class="box-character-item" 
							v-for="(character, index) in modalBoxCharacters" 
							:key="index"
						>
							<view class="box-character-info">
								<view class="character-avatar-container">
									<image 
										class="character-avatar" 
										:src="imgSrc(pAvatar(character))" 
										mode="aspectFit"
										@error="onModalAvatarError(index)"
									></image>
									<image 
										v-if="character.hotcharacter" 
										class="hot-character-icon" 
										src="/static/hot.png" 
										mode="aspectFit"
									></image>
								</view>
								<view class="character-details">
									<view class="character-name-line">
										<text class="character-name">{{ character.name }}</text>
										<text v-if="character.nolyELITE1" class="elite-tag">仅精一</text>
									</view>
									<view class="market-price-tags" v-if="character.market_price">
						<image class="mp-src-logo" v-if="character.mpFrom === 'kiandao'" src="/static/qiandao-badge.png" mode="aspectFit"></image>
										<text 
											class="price-tag elite1-tag" 
											v-if="character.market_price.ELITE1"
										>
											精一 {{ character.market_price.ELITE1 }}元
										</text>
										<text 
											class="price-tag elite2-tag" 
											v-if="character.market_price.ELITE2 && !character.nolyELITE1"
										>
											精二 {{ character.market_price.ELITE2 }}元
										</text>
									</view>
								</view>
							</view>
							<button 
								class="favorite-btn" 
								:class="isFavoriteCharacter(character.name) ? 'favorited' : ''"
								@click="toggleFavoriteCharacter(character.name)"
							>
								{{ isFavoriteCharacter(character.name) ? '已收藏' : '收藏' }}
							</button>
						</view>
					</view>
				</scroll-view>
				<view class="image-modal-footer">
					<view class="modal-footer-actions">
						<button class="select-all-btn" @click.stop="selectAllCharacters">
							{{ isAllSelected ? '取消全选' : '全选' }}
						</button>
						<button 
							class="favorite-box-btn" 
							:class="isFavorite(currentBoxId) ? 'favorited' : ''"
							@click.stop="toggleFavorite(currentBoxId)"
						>
							{{ isFavorite(currentBoxId) ? '已收藏本盒' : '收藏本盒' }}
						</button>
					</view>
					<text class="image-tip">点击干员右侧的收藏按钮进行收藏</text>
					<text class="image-tip" v-if="showMarketPrice">市价信息不定期更新 · 参考价固定 · 仅供参考</text>
				</view>
			</view>
		</view>
		
		<!-- 盒号详情弹窗（用于干员查询结果点击盒号标签） -->
		<view class="box-detail-modal" v-if="showBoxDetailModal" @click="closeBoxDetail">
			<view class="box-detail-content" @click.stop>
				<view class="box-detail-header">
					<view class="box-detail-header-left">
						<text class="box-detail-title">盒号 {{ selectedBox?.boxId }}</text>
						<view class="box-face-btn" @click.stop="openBoxPassport(selectedBox.boxId, selectedBox.boxType)">
							<view class="box-face-icon"></view>
							<text class="box-face-btn-t">本盒卡面</text>
						</view>
						<view
							class="box-fav-btn"
							:class="{ favorited: selectedBox && isFavorite(selectedBox.boxId) }"
							@click.stop="toggleFavorite(selectedBox.boxId)"
						>
							<ak-icon :name="selectedBox && isFavorite(selectedBox.boxId) ? 'star' : 'star-outline'" :tone="selectedBox && isFavorite(selectedBox.boxId) ? 'white' : 'default'" size="22" /><text class="ak-text-gap">{{ selectedBox && isFavorite(selectedBox.boxId) ? '已收藏' : '收藏' }}</text>
						</view>
						<view class="box-fix-btn" @click.stop="goToBoxFeedback(selectedBox.boxId)">纠错</view>
						<text class="box-detail-type-tag" :class="'tag-' + getBoxTypeClass(selectedBox.boxType)">{{ getBoxTypeText(selectedBox.boxType) }}</text>
					</view>
					<view class="box-detail-header-right">
						<view class="bd-nav" v-if="boxDetailNavIds.length > 1">
							<text class="bd-nav-btn" :class="{ off: boxDetailNavIdx <= 0 }" @click="boxDetailStep(-1)">‹</text>
							<text class="bd-nav-pos">{{ boxDetailNavIdx + 1 }}/{{ boxDetailNavIds.length }}</text>
							<text class="bd-nav-btn" :class="{ off: boxDetailNavIdx >= boxDetailNavIds.length - 1 }" @click="boxDetailStep(1)">›</text>
						</view>
						<button class="close-btn" @click="closeBoxDetail">×</button>
					</view>
				</view>
				<scroll-view class="box-detail-body" scroll-y v-if="selectedBox">
					<!-- 官方图片 -->
					<view class="box-image-section" v-if="selectedBox.Box_ImageUrl">
						<view 
							class="box-image-wrapper"
							:class="{ 'expanded': selectedBox.isImageExpanded }"
							@click="previewBoxImage(selectedBox.Box_ImageUrl)"
						>
							<image 
								class="box-official-image" 
								:src="imgSrc(selectedBox.Box_ImageUrl)" 
								mode="widthFix"
							></image>
							<view class="image-preview-hint">
								<view class="preview-hint-text ak-row"><ak-icon name="search" size="24" tone="white" /><text>点击查看大图</text></view>
							</view>
						</view>
						<view 
							class="image-expand-btn"
							v-if="selectedBox.showExpandBtn"
							@click.stop="toggleImageExpand(selectedBox)"
						>
							<text class="expand-icon">{{ selectedBox.isImageExpanded ? '▲' : '▼' }}</text>
							<text class="expand-text">{{ selectedBox.isImageExpanded ? '收起' : '展开' }}</text>
						</view>
					</view>
					
					<!-- 基本信息 -->
					<view class="box-info-grid">
						<view class="info-item">
							<text class="info-label">首发日期</text>
							<text class="info-value">{{ formatDate(selectedBox.release_date) }}</text>
						</view>
						<view class="info-item">
							<text class="info-label">价格</text>
							<text class="info-value">{{ selectedBox.retail_price || '未知' }}</text>
						</view>
						<view class="info-item">
							<text class="info-label">类型</text>
							<text class="info-value">{{ selectedBox.type === true || selectedBox.type === 'true' ? '盲抽' : '单领' }}</text>
						</view>
						<view class="info-item replicate-section">
							<text class="info-label">复刻记录</text>
							<view class="replicate-list" v-if="getReplicateRecords(selectedBox).length">
								<text class="replicate-line" v-for="(rec, rIdx) in getReplicateRecords(selectedBox)" :key="rIdx">{{ rec }}</text>
							</view>
							<text class="replicate-line-empty" v-else>暂无记录</text>
						</view>
					</view>
					
					<!-- 干员列表 -->
					<view class="characters-section">
						<!-- <text class="section-title">干员列表（{{ selectedBox.characters?.length || 0 }} 位）</text> -->
						<view class="characters-grid-compact">
							<view 
								class="character-item-compact" 
								v-for="(character, charIndex) in selectedBox.characters" 
								:key="charIndex"
								@click="onCharacterInBoxClick(character.name, selectedBox.boxId)"
							>
								<view class="character-avatar-wrap">
									<image 
										class="character-avatar-compact" 
										:src="imgSrc(pAvatar(character))" 
										mode="aspectFit"
									></image>
									<image 
										v-if="character.hotcharacter" 
										class="hot-character-icon" 
										src="/static/hot.png" 
										mode="aspectFit"
									></image>
									<view 
										class="favorite-indicator" 
										:class="isFavoriteCharacter(character.name) ? 'favorited' : ''"
									>
										<ak-icon :name="isFavoriteCharacter(character.name) ? 'star' : 'star-outline'" :tone="isFavoriteCharacter(character.name) ? 'white' : 'default'" size="18" />
									</view>
								</view>
								<view class="character-info-compact">
									<text class="character-name-compact">{{ character.name }}</text>
									<text v-if="character.nolyELITE1" class="elite-tag-compact">仅精一</text>
									<view v-if="supportsPassportPreview(selectedBox.boxType) && hasPassportArt(character.name)" class="char-card-link" @click.stop="openPassportPreview(character.name, selectedBox.boxId)">
										<text class="char-card-link-t">通行证卡面 ›</text>
									</view>
								</view>
							</view>
						</view>
					</view>
				</scroll-view>
			</view>
		</view>
		<ak-music-bar />
	</view>

		<!-- 干员所在其他盒号弹窗 -->
		<view class="modal-mask" v-if="showCharBoxesModal" @click="closeCharBoxesModal">
			<view class="char-boxes-modal" @click.stop>
				<view class="char-boxes-header">
					<text class="char-boxes-title">「{{ charBoxesName }}」还在这些盒号</text>
					<view class="modal-close" @click="closeCharBoxesModal"><ak-icon name="close" size="32" /></view>
				</view>
				<scroll-view class="char-boxes-body" scroll-y>
					<view v-if="charBoxesList.length === 0" class="char-boxes-empty">
						<text>未在其他盒号中出现</text>
					</view>
					<view
						v-for="(bid, idx) in charBoxesList"
						:key="idx"
						class="char-box-chip"
						@click="openOtherBox(bid)"
					>
						<text class="char-box-chip-text">{{ bid }}</text>
						<text class="char-box-chip-arrow">▶</text>
					</view>
				</scroll-view>
			</view>
		</view>

</template>

<script>
	import errorLog from "@/utils/errorLog.js";
	import avatarMixin from "@/utils/avatarMixin.js";
import wideLayout from "@/utils/wideLayout.js";
import { fmtDateTime, fmtDateTimeSec } from "@/utils/format.js";
import { mergeGuessData, pruneStoredGuessData } from "@/utils/guessData.js";
import { askBarcodeSubmit } from "@/utils/feedbackSubmit.js";
	import { boxCtx, emptyFacets, FACET_GROUPS, optionsOf, optionLabel, matchCharFacets, hasFacets } from "@/utils/avatarPref.js";
import { markDailyTask } from "@/utils/dailyTask.js";
	import { fetchSelfHosted } from "@/utils/knowCloudProxy.js";
import * as boxDataSync from "@/utils/boxDataSync.js";
import { loadBoxes } from "@/utils/boxLoader.js";
import { resolveMarketPrice } from "@/utils/marketPrice.js";
import { openLink, linkActionText } from "@/utils/openLink.js";
import { hasPassportArt as artExists } from "@/utils/passportArt.js";
import { isMpLoggedIn, syncFavoritesWithAccount, pushFavoritesToAccount } from "@/utils/mpAccount.js";

// 查询记录（搜索历史）：只存本机，7 天自动过期，可手动清空
const SEARCH_HISTORY_KEY = 'searchHistoryRecords';
const SEARCH_HISTORY_DAYS = 7;
const SEARCH_HISTORY_MAX = 20;
	// 开源版本：知晓云配置已禁用，使用 GitHub 直链
	const GITHUB_DATA_SOURCES = {
		searchWordUrl: 'https://raw.githubusercontent.com/awadwd/arknights-authorization-data/refs/heads/main/searchWord.json'
	};
	
	// 知晓云配置 - 开源版本clientId为空，商业版请配置知晓云
	const KNOW_CLOUD_CONFIG = {
		clientId: '21680db9b1362913357c',
		baseUrl: 'https://21680db9b1362913357c.myminapp.com/hserve/v2.2',
		tableNames: {
			choearth_notice: 'choearth_notice',
			more_notice: 'more_notice',
			Version: 'Version',
			SearchWord_Version: 'SearchWord_Version'
		}
	}

	export default {

		mixins: [avatarMixin, wideLayout],

		data() {
			return {
				// 主题模式
				themeMode: 'simple',
				toolbarCollapsed: false,
				lastScrollTop: 0,
				hasEnoughResults: false,
				searchText: '',
				searchType: 'character',
				// 两个独立搜索框：干员 / 盒号（query 只存输入，searchText 仍供原逻辑使用）
				charQuery: '',
				boxQuery: '',
				activeField: 'character',
				mobilePane: 'character',   // 手机端 tab：当前显示的栏（Windows 壳忽略）

				// 隐私协议（官方API）
				showPrivacyModal: false,
				privacyContractName: '《隐私保护指引》',
				pendingScanAction: false,
				searchResults: [],            // 兼容旧逻辑（不再渲染）
				charResults: [],              // 左栏：干员查询结果
				boxResults: [],               // 右栏：盒号查询结果
				charSearched: false,
				boxSearched: false,
				hasSearched: false,
				characterData: [],
				dataStatusMessage: '',
				cloudUpdateTime: '',
				localUpdateTime: '',
				currentVersion: '',
				dataUrl: '',
				defaultAvatar: '/static/default-avatar.png',
				shouldAutoSearch: false,
				
				// 筛选相关数据
				filterIndex: 0,
				filterOptions: ['全部盒类型', '常规款', '白名单凭证', '特别通行认证', '联动款', '音律联觉通行证'],
				filterMap: {
					0: 'all',
					1: 'normal',
					2: 'whitelist',
					3: 'special',
					4: 'cooperation',
					5: 'ambience'
				},
				
				// 搜索设置
				enableEnglishSearch: false,
				enableJapaneseSearch: false,
				enableNicknameSearch: false,
				searchWords: [],
				customSearchWords: [],
				
				// 内置外号映射表（示例，真实数据从gitcode获取)
				builtinNicknames: {
					'阿米娅': ['兔兔', '阿米驴', 'amiya'],
					'温蒂': ['weedy', '推推'],
					'维什戴尔': ['ew', 'EW'],
					'逻各斯': ['李狗剩', 'Logos'],
					'星熊': ['鬼姐'],
					'塑心': ['阿尔图罗'],
					'凯尔希': ['老猞猁', '牢猫'],
				},
				
				// 盒号选择模态框相关数据
				showBoxSelectionModal: false,
				modalTitle: '',
				modalBoxList: [],
				
				// 盒内干员收藏模态框
				showBoxCharactersModal: false,
				currentBoxId: '',
				modalBoxCharacters: [],
				
				// 盒号详情弹窗（用于干员查询结果）
				showBoxDetailModal: false,
				showCharBoxesModal: false,
				charBoxesList: [],
				charBoxesName: '',
				barcodeMap: {},
				selectedBox: null,
				
				// 搜索建议相关数据
				showSearchSuggestions: false,
				searchSuggestions: [],
				suggestionsPage: 1,
				suggestionsPageSize: 10,
				suggestionLoadTimer: null,
				blurTimer: null,
				
				// 收藏数据
				favoriteBoxIds: [],
				favoriteCharacterNames: [],
				// 最近查询记录 [{ type:'character'|'box', q:'关键词', at:时间戳 }]
				searchHistory: [],
				
				// 知晓云重试计数
				retryCount: 0,
				latestVersion: '',
				
				// ============= 新增：高级筛选相关数据 =============
				showAdvancedFilter: false,           // 是否显示高级筛选模态框
				// 发布时间筛选值
				charFacets: emptyFacets(),
				facetApplyTimer: null,
				facetExpanded: false,
				filterBodyHeight: 0,          // scroll-view 实测高度（0 = 自适应）
				facetGroups: FACET_GROUPS,
				filterYear: '',                       // 选中的年份，如'2024'
				filterMonth: '',                       // 选中的月份，如'05'
				filterDay: '',                         // 选中的日期，如'01'
				filterYearIndex: 0,                     // 年份选择器索引
				filterMonthIndex: 0,                     // 月份选择器索引
				filterDayIndex: 0,                       // 日期选择器索引
				yearOptions: ['全部年份'],                // 年份选项
				monthOptions: ['全部月份'],               // 月份选项
				dayOptions: ['全部日期'],                  // 日期选项
				// 复刻状态筛选
				filterReplicate: '',                     // ''全部，'true'有复刻，'false'无复刻
				// 盲抽/单领筛选
				filterType: '',                           // ''全部，'true'盲抽，'false'单领/赠品
				// 我的收藏筛选
				filterFavBox: false,
				filterFavChar: false,
				// 盒号详情弹窗内左右切换的盒号列表（从干员结果点盒号进来时 = 该干员的盒号列表）
				boxDetailNavIds: [],
			}
		},
		computed: {
			searchPlaceholder() {
				return this.searchType === 'character' ? 
					'请输入干员名称，如：阿米娅' : 
					'请输入盒号，如：1 或 1.0';
			},
			currentFilter() {
				return this.filterMap[this.filterIndex] || 'all';
			},
			hasEnabledSearchModes() {
				return this.enableEnglishSearch || this.enableJapaneseSearch || this.enableNicknameSearch;
			},
			displayedSuggestions() {
				const startIndex = 0;
				const endIndex = this.suggestionsPage * this.suggestionsPageSize;
				return this.searchSuggestions.slice(startIndex, endIndex);
			},
			// 建议面板是否真在展示。不能只判 showSearchSuggestions：聚焦那一刻它就是 true 了，
			// 但数据还没回来（length=0），这时把「查询」键收掉，用户会觉得按钮凭空消失。
			charSuggesting() {
				return this.showSearchSuggestions && this.activeField === 'character' &&
					this.searchSuggestions.length > 0;
			},
			boxSuggesting() {
				return this.showSearchSuggestions && this.activeField === 'box' &&
					this.searchSuggestions.length > 0;
			},
			hasMoreSuggestions() {
				return this.displayedSuggestions.length < this.searchSuggestions.length;
			},
			isAllSelected() {
				if (this.modalBoxCharacters.length === 0) return false;
				return this.modalBoxCharacters.every(character => 
					this.isFavoriteCharacter(character.name)
				);
			},
			// 是否有高级筛选条件
			hasAdvancedFilter() {
				return this.filterYear !== '' || this.filterMonth !== '' || this.filterDay !== '' ||
				       this.filterReplicate !== '' || this.filterType !== '' || this.filterFavBox || this.filterFavChar || hasFacets(this.charFacets);
			},
			boxDetailNavIdx() {
				const id = this.selectedBox ? this.selectedBox.boxId : '';
				return this.boxDetailNavIds.indexOf(id);
			},
			// 年份选择器显示文本
			filterYearText() {
				return this.filterYear || '全部年份';
			},
			filterMonthText() {
				return this.filterMonth ? this.filterMonth + '月' : '全部月份';
			},
			filterDayText() {
				return this.filterDay ? this.filterDay + '日' : '全部日期';
			}
		},
		onLoad(options) {
			
			// 加载主题设置
			this.loadThemeSetting();

		    uni.setNavigationBarTitle({
		        title: '明日方舟通行证查询工具'
		    });

		    console.log('页面加载，开始初始化数据...');
		    
		    // func_search 跳转：按类型直接选择搜索方式
		    if (options.type) {
		        this.searchType = options.type; // 'character' 或 'box'
		    }
		    
		    if (options.searchText && options.searchType) {
		        this.searchText = decodeURIComponent(options.searchText);
		        this.searchType = options.searchType;
		        this.shouldAutoSearch = true;
		    }
		    
		    // 日历页跳转：自动填入盒号并触发搜索
		    if (options.fromCalendar === 'true') {
		        const calBoxId = uni.getStorageSync('calendarSearchBoxId');
		        if (calBoxId) {
		            this.searchType = 'box';
		            this.searchText = String(calBoxId);
		            this.shouldAutoSearch = true;
		            uni.removeStorageSync('calendarSearchBoxId');
		        }
		    }
		    
		    // 扫码页跳转：自动填入盒号并搜索
		    const scannedBoxId = uni.getStorageSync('scannedBoxId');
		    if (scannedBoxId) {
		        this.searchType = 'box';
		        this.searchText = String(scannedBoxId);
		        this.shouldAutoSearch = true;
		        uni.removeStorageSync('scannedBoxId');
		    }

		    // 扫码页跳转：自动填入干员名并搜索
		    const charName = uni.getStorageSync('searchCharacterName');
		    if (charName) {
		        this.searchType = 'character';
		        this.searchText = charName;
		        this.shouldAutoSearch = true;
		        uni.removeStorageSync('searchCharacterName');
		    }
		    
		    // 预填（日历 / 扫码 / 跳转参数）同步到对应输入框
		    // ★ 还要把窄屏的分类切过去：搜索类型改了但 pane 没切，
		    //   手机上会停在「按干员名查询盒号」，按盒号查出来的结果根本看不见
		    if (this.searchType === 'box') {
		        this.mobilePane = 'box';
		        this.activeField = 'box';
		    } else if (this.searchType === 'character') {
		        this.mobilePane = 'character';
		        this.activeField = 'character';
		    }
		    this.syncQueryField();

		    this.loadLocalData();
		    this.loadSearchSettings();
		    this.loadFavorites();
		    this.loadSearchHistory();
		    this.syncAccountFavorites();
		    
		    // 先尝试从本地加载搜索词数据
		    this.loadSearchWordsFromLocal();
		    
		    // 如果本地没有数据或数据无效，尝试从云端获取
		    if (this.enableEnglishSearch || this.enableNicknameSearch) {
		        if (this.searchWords.length === 0) {
		            console.log('本地搜索词数据为空，开始从云端获取');
		            this.fetchSearchWordsFromCloud();
		        } else {
		            console.log('使用本地搜索词数据，数量:', this.searchWords.length);
		        }
		    }
		    
		    uni.showShareMenu && uni.showShareMenu({
		        withShareTicket: true,
		        menus: ['shareAppMessage', 'shareTimeline']
		    });
		},
		onShow() {
			this.refreshAvatarPref();
		    // 每次页面显示时重新加载搜索设置和收藏数据
		    this.loadSearchSettings();
		    this.loadFavorites();
		    this.loadSearchHistory();
		    this.syncAccountFavorites();
		    
		    // 强制重新加载搜索词数据
		    this.loadSearchWordsFromLocal();
		    
		    console.log('Search页面 onShow - 重新加载搜索设置');
		    
		    // 检查是否需要重新获取搜索词数据
		    if (this.enableEnglishSearch || this.enableNicknameSearch) {
		        const lastFetchTime = uni.getStorageSync('lastSearchWordsFetch');
		        const now = Date.now();
		        // 如果超过30分钟没有更新，重新获取
		        if (!lastFetchTime || (now - lastFetchTime) > 1800000) {
		            this.fetchSearchWordsFromCloud();
		        } else {
		            console.log('搜索词数据在有效期内，使用本地缓存');
		        }
		    }
		    // 从识卡 / 扫码等页面 navigateBack 回来时只走 onShow（不再走 onLoad），补一次待查词消费
		    this.consumeSearchRequest();
		},
		onShareAppMessage() {
			let title = '方舟通行证谷子查询工具-搜索工具';
			let path = '/pages/Search/Search';
			
			if (this.searchText && this.hasSearched) {
				if (this.searchType === 'character') {
					title = `明日方舟通行证 - ${this.searchText} 所在盒搜索结果`;
					path = `/pages/Search/Search?searchText=${encodeURIComponent(this.searchText)}&searchType=character`;
				} else {
					title = `明日方舟通行证 - 盒号 ${this.searchText} 干员搜索结果`;
					path = `/pages/Search/Search?searchText=${encodeURIComponent(this.searchText)}&searchType=box`;
				}
				
				const total = this.charResults.length + this.boxResults.length;
				if (total > 0) {
					title += ` (${total}个结果)`;
				}
			}
			
			return {
				title: title,
				path: path,
				imageUrl: ''
			}
		},
		onShareTimeline() {
			return {
				title: '方舟通行证谷子查询工具-搜索工具',
				imageUrl: ''
			}
		},
		onUnload() {
			if (this.facetApplyTimer) { clearTimeout(this.facetApplyTimer); this.facetApplyTimer = null; }
		},

		methods: {
			logError(e, ctx) {
				try {
					errorLog.logError(e, ctx);
				} catch (logErr) {
					console.error('[logError] storage failed:', logErr);
				}
			},
			onResultScroll(e) {
				const scrollTop = e.detail.scrollTop;
				const delta = scrollTop - this.lastScrollTop;
				const hasEnough = this.charResults.length + this.boxResults.length > 3;
				
				if (hasEnough) {
					if (delta > 10 && !this.toolbarCollapsed) {
						// 往下滑 → 收起工具栏
						this.toolbarCollapsed = true;
					} else if (delta < -10 && this.toolbarCollapsed) {
						// 往上滑 → 展开工具栏
						this.toolbarCollapsed = false;
					}
				}
				
				this.lastScrollTop = scrollTop;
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

			// 知晓云 API 请求封装
			async knowCloudRequest(tableName, options = {}, retryCount = 0) {
				// 优先走自建 API，失败则回落知晓云
				try {
				  const sh = await fetchSelfHosted(tableName, options);
				  if (sh) return sh;
				} catch (e) {
				  // 忽略，继续走知晓云
				}
				if (retryCount > 3) {
					console.error('知晓云请求重试次数过多');
					throw new Error('知晓云请求重试次数过多');
				}
				
				try {
					const tableNameKey = KNOW_CLOUD_CONFIG.tableNames[tableName];
					if (!tableNameKey) {
						throw new Error(`未找到表 ${tableName} 的配置`);
					}
					
					let url = `${KNOW_CLOUD_CONFIG.baseUrl}/table/${tableNameKey}/record/`;
					
					if (options.data) {
						const params = [];
						Object.keys(options.data).forEach(key => {
							params.push(`${key}=${encodeURIComponent(options.data[key])}`);
						});
						if (params.length > 0) {
							url += `?${params.join('&')}`;
						}
					}
					
					const requestOptions = {
						url: url,
						method: options.method || 'GET',
						header: {
							'X-Hydrogen-Client-ID': KNOW_CLOUD_CONFIG.clientId,
							'Content-Type': 'application/json'
						},
						timeout: 8000,
						...options
					};
					
					if (options.header) {
						Object.assign(requestOptions.header, options.header);
					}
					
					console.log('发送知晓云请求:', requestOptions.url);
					
					const res = await uni.request(requestOptions);
					
					console.log('知晓云响应状态:', res.statusCode);
					
					if (res.statusCode === 200) {
						return res.data;
					} else {
						console.error('知晓云请求错误:', res.statusCode, res.data);
						throw new Error(`请求失败: ${res.statusCode}`);
					}
				} catch (error) {
					this.logError(error);
					console.error(`知晓云请求失败 (${tableName}):`, error);
					if (retryCount < 3) {
						console.log(`第${retryCount + 1}次重试...`);
						return await this.knowCloudRequest(tableName, options, retryCount + 1);
					}
					throw error;
				}
			},
			
			// 从知晓云获取搜索词数据 - 修复版
			async fetchSearchWordsFromCloud() {
				try {
					console.log('开始从知晓云获取搜索词数据...');
					
					const res = await this.knowCloudRequest('SearchWord_Version', {
						data: {
							limit: 1000,
							offset: 0
						}
					});
					
					console.log('知晓云搜索词数据响应:', res);
					
					if (res && res.objects && res.objects.length > 0) {
						const firstObj = res.objects[0];
						
						// 检查是否是版本记录（有url字段），需要从url下载实际数据
						if (firstObj && firstObj.url) {
							console.log('检测到版本记录，开始下载搜索词JSON:', firstObj.url);
							
							const jsonRes = await new Promise((resolve, reject) => {
								uni.request({
									url: firstObj.url,
									success: (res2) => {
										if (res2.statusCode === 200 && res2.data) {
											resolve(res2.data);
										} else {
											reject(new Error('下载失败: ' + res2.statusCode));
										}
									},
									fail: reject
								});
							});
							
							// 处理下载的JSON数据
							const searchWordsData = this.processSearchWordData(jsonRes);
							this.saveSearchWordsData(searchWordsData);
							return;
						}
						
						// 直接是搜索词数据
						const searchWordsData = this.processSearchWordData(res.objects);
						this.saveSearchWordsData(searchWordsData);
					}
				} catch (error) {
					this.logError(error);
					console.error('从知晓云获取搜索词失败:', error);
					this.loadSearchWordsFromLocal();
				}
			},
			
			// 处理搜索词数据（提取公共逻辑）
			processSearchWordData(data) {
				const searchWordsData = [];
				const items = Array.isArray(data) ? data : (data.objects || []);
				
				items.forEach(item => {
					// 检查是否是 {character1: {name, englishname, serachword}} 格式
					let charData = item;
					const keys = Object.keys(item);
					if (keys.length === 1 && typeof item[keys[0]] === 'object') {
						// 是嵌套格式，取内层对象
						charData = item[keys[0]];
					}
					
					// 跳过无效数据
					if (!charData.name || charData.name.trim() === '') {
						return;
					}
					
					// 处理searchword字段（注意：原始数据中是 serachword 拼写错误）
					let searchword = [];
					const searchWordSource = charData.searchword || charData.serachword || charData.SearchWord || charData.searchWord;
					if (searchWordSource) {
						if (Array.isArray(searchWordSource)) {
							searchword = searchWordSource;
						} else if (typeof searchWordSource === 'string') {
							try {
								const parsed = JSON.parse(searchWordSource);
								if (Array.isArray(parsed)) {
									searchword = parsed;
								} else {
									searchword = searchWordSource.split(/[,，、]/).map(w => w.trim()).filter(w => w);
								}
							} catch (e) {
								this.logError(e);
								searchword = searchWordSource.split(/[,，、]/).map(w => w.trim()).filter(w => w);
							}
						}
					}
					
					// 处理其他字段
					const searchWordItem = {
						name: charData.name.trim(),
						englishname: (charData.englishname || charData.EnglishName || '').trim(),
						japanesename: (charData.japanesename || charData.JapaneseName || '').trim(),
						searchword: searchword
					};
					
					// 只添加有效的英文名和日文名
					if (searchWordItem.englishname === '') {
						delete searchWordItem.englishname;
					}
					if (searchWordItem.japanesename === '') {
						delete searchWordItem.japanesename;
					}
					
					// 如果searchword为空数组，删除该字段
					if (searchWordItem.searchword.length === 0) {
						delete searchWordItem.searchword;
					}
					
					searchWordsData.push(searchWordItem);
				});
				
				return searchWordsData;
			},
			
			// 保存搜索词数据到本地
			saveSearchWordsData(searchWordsData) {
				console.log('处理后的搜索词数据:', searchWordsData.length, '条');
				
				// 保存到本地存储
				uni.setStorageSync('searchWords', searchWordsData);
				uni.setStorageSync('lastSearchWordsFetch', Date.now());
				
				// 更新当前页面的搜索词
				this.searchWords = searchWordsData;
				console.log('搜索词数据获取成功，数量:', searchWordsData.length);
				
				// 显示成功提示
				setTimeout(() => {
					uni.showToast({
						title: '搜索词数据已更新',
						icon: 'success',
						duration: 2000
					});
				}, 500);
			},
			
			/// 从本地存储加载搜索词数据 - 增强版本
loadSearchWordsFromLocal() {
    try {
        console.log('开始从本地加载搜索词数据...');
        
        const localSearchWords = uni.getStorageSync('searchWords');
        console.log('从本地存储读取的searchWords:', localSearchWords);
        
        if (localSearchWords && Array.isArray(localSearchWords) && localSearchWords.length > 0) {
            this.searchWords = localSearchWords;
            console.log('从本地加载搜索词数据成功，数量:', localSearchWords.length);
            
            // 验证数据格式
            const validWords = this.validateSearchWords(localSearchWords);
            console.log('有效搜索词数据数量:', validWords);
            
            // 如果数据无效，尝试从云端重新获取
            if (validWords === 0) {
                console.warn('本地搜索词数据格式无效，尝试重新获取');
                if (this.enableEnglishSearch || this.enableNicknameSearch) {
                    this.fetchSearchWordsFromCloud();
                }
            }
        } else {
            console.warn('本地无搜索词数据或数据格式不正确');
            this.searchWords = [];
            
            // 如果启用了搜索功能但本地没有数据，自动获取
            if (this.enableEnglishSearch || this.enableNicknameSearch) {
                console.log('启用了搜索功能但无本地数据，开始从云端获取');
                this.fetchSearchWordsFromCloud();
            }
        }
    } catch (e) {
    	this.logError(e);
        console.error('从本地加载搜索词数据失败:', e);
        this.searchWords = [];
    }
},

// 验证搜索词数据格式
validateSearchWords(searchWords) {
    if (!Array.isArray(searchWords)) return 0;
    
    let validCount = 0;
    searchWords.forEach(item => {
        // 检查是否包含必需字段
        if (item && item.name && typeof item.name === 'string' && item.name.trim() !== '') {
            validCount++;
        }
    });
    
    return validCount;
},
			
			// 从知晓云获取数据URL和版本信息
			async getDataUrlFromMinapp() {
				try {
					const res = await this.knowCloudRequest('Version', {
						data: {
							limit: 1,
							offset: 0
						}
					});
					
					console.log('知晓云版本信息响应:', res);
					
					if (res && res.objects && res.objects.length > 0) {
						const versionData = res.objects[0];
						console.log('版本数据:', versionData);
						return {
							url: versionData.url || '',
							version: versionData.version || versionData.Version || '',
							cloudUpdateTime: versionData.updated_at || versionData.created_at || ''
						};
					} else {
						console.error('知晓云返回数据格式不正确:', res);
						throw new Error('未找到版本数据或数据格式不正确');
					}
				} catch (error) {
					this.logError(error);
					console.error('从知晓云获取URL失败:', error);
					throw error;
				}
			},
			
			// 搜索相关方法
			// 手机端：双栏收成一张卡片，用顶部 tab 切换查看（Windows 壳不用）
			switchPane(type) {
				this.mobilePane = type;
				this.activeField = type;
				this.searchType = type;
				this.searchText = type === 'character' ? this.charQuery : this.boxQuery;
				this.hideSuggestions();
			},

			// 两个搜索框共用一个 searchType / searchText 状态，只是入口不同
			syncQueryField() {
				if (this.searchType === 'character') this.charQuery = this.searchText;
				else this.boxQuery = this.searchText;
			},

			// 识卡点亮的「查该干员所在盒号 / 查盒号内干员」把待查词写进本地后 navigateBack 回来，
			// 页面已在栈里不会再走 onLoad，这里补消费一次（onLoad 里首次进入的逻辑不动）
			consumeSearchRequest() {
				let type = '';
				let q = '';
				const charName = uni.getStorageSync('searchCharacterName');
				if (charName) {
					type = 'character';
					q = String(charName);
					uni.removeStorageSync('searchCharacterName');
				} else {
					const scannedBoxId = uni.getStorageSync('scannedBoxId');
					if (scannedBoxId) {
						type = 'box';
						q = String(scannedBoxId);
						uni.removeStorageSync('scannedBoxId');
					}
				}
				if (!type || !q) return;
				this.searchType = type;
				this.mobilePane = type;
				this.activeField = type;
				this.searchText = q;
				this.syncQueryField();
				this.showSearchSuggestions = false;
				if (this.characterData && this.characterData.length > 0) {
					this.$nextTick(() => { this.handleSearch(); });
				} else {
					// 数据还没加载完：交给 loadLocalData / 更新完成后的 shouldAutoSearch 兜底
					this.shouldAutoSearch = true;
				}
			},

			// 识卡查询入口：拍照识别通行证 → 回本页按干员名查所在盒号
			openPassScan() {
				uni.navigateTo({
					url: '/package_card/pass_scan/pass_scan?from=search',
					fail() { uni.showToast({ title: '打不开识卡页面', icon: 'none' }); }
				});
			},

			onFieldFocus(type) {
				this.activeField = type;
				this.searchType = type;
				this.searchText = type === 'character' ? this.charQuery : this.boxQuery;
				this.onSearchFocus();
			},

			onFieldInput(type, e) {
				const value = e && e.detail ? e.detail.value : '';
				this.activeField = type;
				this.searchType = type;
				if (type === 'character') this.charQuery = value;
				else this.boxQuery = value;
				this.searchText = value;
				this.onSearchInput();
			},

			searchCharacter() {
				this.searchType = 'character';
				this.activeField = 'character';
				this.searchText = this.charQuery;
				this.handleSearch();
			},

			searchBox() {
				this.searchType = 'box';
				this.activeField = 'box';
				this.searchText = this.boxQuery;
				this.handleSearch();
			},

			onSearchFocus() {
				this.showSearchSuggestions = true;
				this.loadSearchSuggestions();
				
				if (this.blurTimer) {
					clearTimeout(this.blurTimer);
					this.blurTimer = null;
				}
			},
			
			onSearchBlur() {
				// 不再自动隐藏
			},
			
			onSearchInput() {
				if (this.suggestionLoadTimer) {
					clearTimeout(this.suggestionLoadTimer);
				}
				this.suggestionLoadTimer = setTimeout(() => {
					this.loadSearchSuggestions();
				}, 300);
			},
			
			hideSuggestions() {
				this.showSearchSuggestions = false;
				
				if (this.blurTimer) {
					clearTimeout(this.blurTimer);
					this.blurTimer = null;
				}
			},
			
			loadSearchSuggestions() {
				if (!this.showSearchSuggestions) return;
				this.suggestionsPage = 1;
				if (this.searchType === 'character') {
					this.loadCharacterSuggestions();
				} else {
					this.loadBoxSuggestions();
				}
			},
			
			loadCharacterSuggestions() {
				const allSuggestions = [];
				
				// 从搜索词数据中添加
				if (this.searchWords && this.searchWords.length > 0) {
					this.searchWords.forEach(item => {
						if (item.name) {
							const suggestion = {
								name: item.name,
								type: 'searchWords'
							};
							
							if (item.englishname) {
								suggestion.englishname = item.englishname;
							}
							if (item.japanesename) {
								suggestion.japanesename = item.japanesename;
							}
							if (item.searchword && Array.isArray(item.searchword) && item.searchword.length > 0) {
								suggestion.searchword = item.searchword;
							}
							
							allSuggestions.push(suggestion);
						}
					});
				}
				
				// 从自定义搜索词中添加
				if (this.customSearchWords && this.customSearchWords.length > 0) {
					this.customSearchWords.forEach(item => {
						if (item.characterName) {
							allSuggestions.push({
								name: item.characterName,
								words: item.words || [],
								type: 'customSearchWords'
							});
						}
					});
				}
				
				// 从内置外号中添加
				Object.keys(this.builtinNicknames).forEach(characterName => {
					allSuggestions.push({
						name: characterName,
						nicknames: this.builtinNicknames[characterName],
						type: 'builtinNicknames'
					});
				});
				
				// 从干员数据中添加
				if (this.characterData && this.characterData.length > 0) {
					const characterNames = new Set();
					this.characterData.forEach(box => {
						for (let i = 1; i <= 10; i++) {
							const charKey = `character${i}`;
							if (box[charKey]) {
								let characterName = '';
								if (typeof box[charKey] === 'string') {
									characterName = box[charKey];
								} else if (box[charKey].name) {
									characterName = box[charKey].name;
								}
								if (characterName && characterName.trim() && !characterNames.has(characterName)) {
									characterNames.add(characterName);
									const exists = allSuggestions.some(suggestion => suggestion.name === characterName);
									if (!exists) {
										allSuggestions.push({
											name: characterName,
											type: 'characterData'
										});
									}
								}
							}
						}
					});
				}
				
				// 根据搜索文本过滤
				let filteredSuggestions = allSuggestions;
				if (this.searchText.trim()) {
					const searchTerm = this.searchText.trim().toLowerCase();
					filteredSuggestions = allSuggestions.filter(suggestion => {
						if (suggestion.name.toLowerCase().includes(searchTerm)) return true;
						if (suggestion.englishname && suggestion.englishname.toLowerCase().includes(searchTerm)) return true;
						if (suggestion.japanesename && suggestion.japanesename.toLowerCase().includes(searchTerm)) return true;
						if (suggestion.searchword && Array.isArray(suggestion.searchword)) {
							for (const nickname of suggestion.searchword) {
								if (nickname.toLowerCase().includes(searchTerm)) return true;
							}
						}
						if (suggestion.words && Array.isArray(suggestion.words)) {
							for (const word of suggestion.words) {
								if (word.toLowerCase().includes(searchTerm)) return true;
							}
						}
						if (suggestion.nicknames && Array.isArray(suggestion.nicknames)) {
							for (const nickname of suggestion.nicknames) {
								if (nickname.toLowerCase().includes(searchTerm)) return true;
							}
						}
						return false;
					});
				}
				
				// 去重并排序
				const uniqueSuggestions = [];
				const seenNames = new Set();
				filteredSuggestions.forEach(suggestion => {
					if (!seenNames.has(suggestion.name)) {
						seenNames.add(suggestion.name);
						uniqueSuggestions.push(suggestion);
					}
				});
				uniqueSuggestions.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
				this.searchSuggestions = uniqueSuggestions;
			},
			
			loadBoxSuggestions() {
				const allBoxSuggestions = [];
				if (this.characterData && this.characterData.length > 0) {
					const seenBoxIds = new Set();
					this.characterData.forEach(box => {
						const boxId = box.Box_id;
						const boxType = box.Box_type || 'normal';
						if (boxId && !seenBoxIds.has(boxId)) {
							seenBoxIds.add(boxId);
							allBoxSuggestions.push({
								name: boxId,
								boxType: boxType,
								type: 'boxData'
							});
						}
					});
				}
				let filteredSuggestions = allBoxSuggestions;
				if (this.searchText.trim()) {
					const searchTerm = this.searchText.trim().toLowerCase();
					filteredSuggestions = allBoxSuggestions.filter(suggestion => {
						if (suggestion.name.toLowerCase().includes(searchTerm)) return true;
						const boxTypeText = this.getBoxTypeText(suggestion.boxType).toLowerCase();
						if (boxTypeText.includes(searchTerm)) return true;
						return false;
					});
				}
				filteredSuggestions.sort((a, b) => {
					const aNum = a.name.match(/\d+(\.\d+)?/);
					const bNum = b.name.match(/\d+(\.\d+)?/);
					if (aNum && bNum) {
						return parseFloat(aNum[0]) - parseFloat(bNum[0]);
					} else if (aNum) {
						return -1;
					} else if (bNum) {
						return 1;
					} else {
						return a.name.localeCompare(b.name, 'zh-CN');
					}
				});
				this.searchSuggestions = filteredSuggestions;
			},
			
			selectSuggestion(suggestion) {
				this.searchText = suggestion.name;
				this.syncQueryField();
				this.showSearchSuggestions = false;
				setTimeout(() => {
					this.handleSearch();
				}, 100);
			},
			
			loadMoreSuggestions() {
				this.suggestionsPage += 1;
			},
			
			getSuggestionTypeText(type) {
				const typeMap = {
					'searchWords': '搜索词',
					'customSearchWords': '自定义',
					'builtinNicknames': '内置外号',
					'characterData': '干员数据',
					'boxData': '盒号数据'
				};
				return typeMap[type] || '未知';
			},
			
			setSearchType(type) {
				this.searchType = type;
				this.searchResults = [];
				this.charResults = [];
				this.boxResults = [];
				this.charSearched = false;
				this.boxSearched = false;
				this.hasSearched = false;
				this.searchText = '';
				this.charQuery = '';
				this.boxQuery = '';
				this.showSearchSuggestions = false;
				this.filterIndex = 0;
			},
			
			onFilterChange(e) {
				this.filterIndex = parseInt(e.detail.value);
				// 筛选变化后，如果已搜索过，重新搜索
				if (this.hasSearched) {
					this.handleSearch();
				}
			},
			
			handleSearch() {
				if (!this.searchText.trim()) {
					uni.showToast({
						title: '请输入搜索内容',
						icon: 'none'
					});
					return;
				}
				if (this.characterData.length === 0) {
					uni.showToast({
						title: '数据未加载，请先更新数据',
						icon: 'none'
					});
					return;
				}
				// 两栏互不影响：只清本次要查的那一栏
				if (this.searchType === 'character') {
					this.charResults = [];
					this.charSearched = true;
				} else {
					this.boxResults = [];
					this.boxSearched = true;
				}
				this.hasSearched = true;
				this.showSearchSuggestions = false;
				this.recordSearchHistory(this.searchType, this.searchText);
				if (this.searchType === 'character') {
					// 每日任务打点
					markDailyTask('search_operator');
					this.searchByCharacter();
				} else {
					// 每日任务打点
					markDailyTask('query_box');
					this.searchByBox();
				}
			},
			
			searchByCharacter() {
				const searchTerm = this.searchText.trim().toLowerCase();
				const characterMap = {};
				
				this.characterData.forEach(box => {
					// 应用盒类型筛选
					if (this.currentFilter !== 'all') {
						const boxType = box.Box_type || 'normal';
						if (this.currentFilter === 'normal') {
							if (boxType && boxType !== 'normal') return;
						} else {
							if (boxType !== this.currentFilter) return;
						}
					}
					
					// ============= 新增：高级筛选 =============
					// 发布时间筛选
					if (!this.passDateFilter(box)) return;
					
					// 复刻状态筛选
					if (!this.passReplicateFilter(box)) return;
					
					// 盲抽/单领筛选
					if (!this.passTypeFilter(box)) return;
					
					// 干员属性筛选
					if (!this.passFacetFilter(box)) return;
					// 仅看我收藏的盒号
					if (this.filterFavBox && !this.favoriteBoxIds.includes(box.Box_id)) return;
					
					// 遍历盒中的干员
					for (let i = 1; i <= 10; i++) {
						const charKey = `character${i}`;
						if (box[charKey]) {
							let characterName = '';
							let imageUrl = '';
							let nolyELITE1 = false;
							let hotcharacter = false;
							let market_price = null;
						let mpFrom = '';
							
							if (typeof box[charKey] === 'string') {
								characterName = box[charKey];
							} else if (box[charKey].name) {
								characterName = box[charKey].name;
								imageUrl = box[charKey].imageUrl || '';
								nolyELITE1 = box[charKey].nolyELITE1 === true;
								hotcharacter = box[charKey].hotcharacter === true;
								const _mp = resolveMarketPrice(box.Box_id, box[charKey]);
						market_price = _mp ? _mp.price : null;
						mpFrom = _mp ? _mp.from : '';
							}
							
							if (characterName) {
								// 仅看我收藏的干员
								if (this.filterFavChar && !this.favoriteCharacterNames.includes(characterName)) continue;
								// 干员属性筛选按「干员」维度生效：不符合的干员直接跳过，而不是整盒保留
								if (hasFacets(this.charFacets) && !matchCharFacets(this.charFacets, characterName)) continue;
								const matchResult = this.checkCharacterMatch(characterName, searchTerm);
								if (matchResult.isMatch) {
									if (!characterMap[characterName]) {
										characterMap[characterName] = {
											characterName: characterName,
											avatar: imageUrl || this.defaultAvatar,
											boxIds: [],
											matchType: matchResult.matchType,
											nolyELITE1: nolyELITE1,
											hotcharacter: hotcharacter,
											market_price: market_price,
								mpFrom: mpFrom
										};
									}
									if (!characterMap[characterName].boxIds.includes(box.Box_id)) {
										characterMap[characterName].boxIds.push(box.Box_id);
									}
									if (characterMap[characterName].avatar === this.defaultAvatar && imageUrl) {
										characterMap[characterName].avatar = imageUrl;
									}
									if (matchResult.matchType && (!characterMap[characterName].matchType || 
										characterMap[characterName].matchType === 'chinese')) {
										characterMap[characterName].matchType = matchResult.matchType;
									}
									if (nolyELITE1) characterMap[characterName].nolyELITE1 = true;
									if (hotcharacter) characterMap[characterName].hotcharacter = true;
									if (market_price) characterMap[characterName].market_price = market_price;
								}
							}
						}
					}
				});
				
				this.charResults = Object.values(characterMap);
				this.charSearched = true;
			},
			
			searchByBox() {
				const searchTerm = this.searchText.trim();
				const cleanSearchTerm = searchTerm.replace(/\s+/g, '');
				const exact = [];
				const loose = [];
				const lowerTerm = cleanSearchTerm.toLowerCase();

				this.characterData.forEach(box => {
					const boxId = String(box.Box_id || '');
					const boxType = box.Box_type || 'normal';

					// 应用盒类型筛选
					if (this.currentFilter !== 'all') {
						if (this.currentFilter === 'normal') {
							if (boxType && boxType !== 'normal') return;
						} else {
							if (boxType !== this.currentFilter) return;
						}
					}

					// ============= 新增：高级筛选 =============
					if (!this.passDateFilter(box)) return;
					if (!this.passReplicateFilter(box)) return;
					if (!this.passTypeFilter(box)) return;
					if (!this.passFacetFilter(box)) return;
					if (this.filterFavBox && !this.favoriteBoxIds.includes(String(box.Box_id))) return;
					if (this.filterFavChar && !this.boxHasFavoriteChar(box)) return;

					if (this.matchBoxId(boxId, boxType, cleanSearchTerm)) {
						exact.push({ box, boxId, boxType });
					} else if (lowerTerm && boxId.toLowerCase().indexOf(lowerTerm) >= 0) {
						// 音律联觉这类纯中文盒号没有数字段，严格规则匹配不到，先记下来做兜底
						loose.push({ box, boxId, boxType });
					}
				});

				// 严格匹配有结果就只用严格结果；空了才退到"包含匹配"，
				// 否则搜 "1" 会把 11.0 / 21.0 / 31.0 全带出来
				const chosen = exact.length ? exact : loose;
				this.boxResults = chosen.map(hit => this.buildBoxResult(hit.box, hit.boxId, hit.boxType));
				this.boxSearched = true;
			},

			/* 盒号匹配规则：完全一致 → 常规款数字号（1 / 1.0）→ 特殊款"前缀+数字" */
			matchBoxId(boxId, boxType, cleanSearchTerm) {
				if (!cleanSearchTerm) return false;
				if (boxId === cleanSearchTerm) return true;

				if (boxType === 'normal' || !boxType) {
					const boxNumberMatch = boxId.match(/^(\d+(?:\.\d+)?)$/);
					if (!boxNumberMatch) return false;
					const boxNumber = boxNumberMatch[1];
					const searchPatterns = [
						boxNumber,
						boxNumber.replace('.0', ''),
						boxNumber.split('.')[0]
					];
					return searchPatterns.indexOf(cleanSearchTerm) >= 0;
				}

				const specialBoxMatch = boxId.match(/^(.+?)(\d+(?:\.\d+)?)$/);
				if (!specialBoxMatch) return false;
				const prefix = specialBoxMatch[1];
				const numberPart = specialBoxMatch[2];
				const matchPatterns = [
					prefix + numberPart,
					prefix + numberPart.replace('.0', ''),
					prefix + numberPart.split('.')[0]
				];
				if (matchPatterns.indexOf(cleanSearchTerm) >= 0) return true;
				if (/^\d+(\.\d+)?$/.test(cleanSearchTerm) && this.currentFilter !== 'all') {
					return [numberPart, numberPart.replace('.0', ''), numberPart.split('.')[0]].indexOf(cleanSearchTerm) >= 0;
				}
				return false;
			},

			/* 一条盒数据 → 结果卡片对象 */
			buildBoxResult(box, boxId, boxType) {
				const characters = [];
				for (let i = 1; i <= 10; i++) {
					const charKey = `character${i}`;
					if (box[charKey]) {
						let characterName = '';
						let imageUrl = '';
						let nolyELITE1 = false;
						let hotcharacter = false;
						let market_price = null;
						let mpFrom = '';

						if (typeof box[charKey] === 'string') {
							characterName = box[charKey];
						} else if (box[charKey].name) {
							characterName = box[charKey].name;
							imageUrl = box[charKey].imageUrl || '';
							nolyELITE1 = box[charKey].nolyELITE1 === true;
							hotcharacter = box[charKey].hotcharacter === true;
							const _mp = resolveMarketPrice(box.Box_id, box[charKey]);
						market_price = _mp ? _mp.price : null;
						mpFrom = _mp ? _mp.from : '';
						}
						if (characterName && characterName.trim()) {
							characters.push({
								name: characterName,
								avatar: imageUrl || this.defaultAvatar,
								nolyELITE1: nolyELITE1,
								hotcharacter: hotcharacter,
								market_price: market_price,
								mpFrom: mpFrom
							});
						}
					}
				}
				return {
					boxId: boxId,
					boxType: boxType,
					Box_ImageUrl: box.Box_ImageUrl || '',
					release_date: box.release_date || '',
					retail_price: box.retail_price || '',
					type: box.type || false,
					replicate: box.replicate || false,
					replicate_date: box.replicate_date || '',
					replicate_date_01: box.replicate_date_01 || '',
					replicate_date_02: box.replicate_date_02 || '',
					replicate_date_03: box.replicate_date_03 || '',
					replicate_date_04: box.replicate_date_04 || '',
					replicate_date_05: box.replicate_date_05 || '',
					characters: characters,
					isImageExpanded: false,
					showExpandBtn: false
				};
			},
			
			// ============= 新增：高级筛选辅助方法 =============
			// 日期筛选
			passDateFilter(box) {
				const releaseDate = box.release_date || '';
				if (this.filterYear && !releaseDate.startsWith(this.filterYear)) return false;
				if (this.filterMonth) {
					const monthPattern = '/' + this.filterMonth + '/';
					if (!releaseDate.includes(monthPattern)) return false;
				}
				if (this.filterDay) {
					const dayPattern = '/' + this.filterDay;
					if (!releaseDate.endsWith(dayPattern)) return false;
				}
				return true;
			},
			
			// 复刻状态筛选
			passReplicateFilter(box) {
				if (this.filterReplicate === '') return true;
				let replicateValue = box.replicate;
				if (typeof replicateValue === 'string') {
					replicateValue = replicateValue === 'true';
				}
				return replicateValue === (this.filterReplicate === 'true');
			},
			
			// 盲抽/单领筛选
			passTypeFilter(box) {
				if (this.filterType === '') return true;
				let typeValue = box.type;
				if (typeof typeValue === 'string') {
					typeValue = typeValue === 'true';
				}
				return typeValue === (this.filterType === 'true');
			},
			
			// 检查字符匹配
			checkCharacterMatch(characterName, searchTerm) {
			    // 中文名匹配（基础匹配）
			    if (characterName.toLowerCase().includes(searchTerm)) {
			        return { isMatch: true, matchType: 'chinese' };
			    }
			    
			    // 如果启用了任何搜索功能，检查搜索词数据
			    if (this.enableEnglishSearch || this.enableJapaneseSearch || this.enableNicknameSearch) {
			        // 查找搜索词数据 - 使用更灵活的匹配
			        const searchWordData = this.searchWords.find(item => {
			            if (!item || !item.name) return false;
			            return item.name === characterName || 
			                   (item.englishname && item.englishname.toLowerCase() === characterName.toLowerCase()) ||
			                   (item.japanesename && item.japanesename === characterName);
			        });
			        
			        if (searchWordData) {
			            // 英文名匹配
			            if (this.enableEnglishSearch && searchWordData.englishname) {
			                const englishName = searchWordData.englishname.toLowerCase();
			                if (englishName.includes(searchTerm)) {
			                    return { isMatch: true, matchType: 'english' };
			                }
			            }
			            
			            // 日文名匹配
			            if (this.enableJapaneseSearch && searchWordData.japanesename) {
			                const japaneseName = searchWordData.japanesename.toLowerCase();
			                if (japaneseName.includes(searchTerm)) {
			                    return { isMatch: true, matchType: 'japanese' };
			                }
			            }
			            
			            // 外号匹配
			            if (this.enableNicknameSearch && searchWordData.searchword) {
			                let searchWords = searchWordData.searchword;
			                if (!Array.isArray(searchWords) && typeof searchWords === 'string') {
			                    // 如果是字符串，尝试分割
			                    searchWords = searchWords.split(/[,，、]/).map(w => w.trim());
			                }
			                
			                if (Array.isArray(searchWords)) {
			                    for (const nickname of searchWords) {
			                        if (nickname && nickname.toLowerCase().includes(searchTerm)) {
			                            return { isMatch: true, matchType: 'nickname' };
			                        }
			                    }
			                }
			            }
			        }
			        
			        // 内置外号匹配
			        if (this.enableNicknameSearch && this.builtinNicknames[characterName]) {
			            for (const nickname of this.builtinNicknames[characterName]) {
			                if (nickname.toLowerCase().includes(searchTerm)) {
			                    return { isMatch: true, matchType: 'nickname' };
			                }
			            }
			        }
			        
			        // 自定义搜索词匹配
			        if (this.enableNicknameSearch) {
			            const customWord = this.customSearchWords.find(item => 
			                item.characterName === characterName
			            );
			            if (customWord && customWord.words && Array.isArray(customWord.words)) {
			                for (const word of customWord.words) {
			                    if (word.toLowerCase().includes(searchTerm)) {
			                        return { isMatch: true, matchType: 'custom' };
			                    }
			                }
			            }
			        }
			    }
			    
			    return { isMatch: false };
			},
			
			getMatchTypeText(matchType) {
				const typeMap = {
					'chinese': '中文名',
					'english': '英文名',
					'japanese': '日文名',
					'nickname': '外号',
					'custom': '自定义搜索词'
				};
				return typeMap[matchType] || '名称';
			},
			
			// 格式化云端时间
			formatCloudTime(time) {
			    if (!time) return '';
			    
			    try {
			        let date;
			        
			        // 判断是否为时间戳（数字或数字字符串，且长度在10-13位之间）
			        if ((typeof time === 'number' || /^\d+$/.test(time)) && 
			            (time.toString().length === 10 || time.toString().length === 13)) {
			            
			            // 如果是10位时间戳（秒），转换为13位（毫秒）
			            const timestamp = parseInt(time);
			            date = timestamp.toString().length === 10 ? 
			                new Date(timestamp * 1000) : 
			                new Date(timestamp);
			        } else {
			            // 尝试作为ISO字符串解析
			            date = new Date(time);
			        }
			        
			        // 检查日期是否有效
			        if (isNaN(date.getTime())) {
			            console.warn('无效的时间格式:', time);
			            return '未知时间';
			        }
			        
			        return fmtDateTime(date);
			    } catch (e) {
			    	this.logError(e);
			        console.error('格式化云端时间失败:', e, '原始时间:', time);
			        return typeof time === 'string' ? time : '时间格式错误';
			    }
			},
			
			getBoxTypeText(boxType) {
				const typeMap = {
					'whitelist': '白名单凭证',
					'special': '特别通行认证',
					'cooperation': '联动款',
					'ambience': '音律联觉通行证',
					'normal': '常规款'
				};
				return typeMap[boxType] || '常规款';
			},
			
			getBoxTypeClass(boxType) {
				const classMap = {
					'whitelist': 'type-whitelist',
					'special': 'type-special',
					'cooperation': 'type-cooperation',
					'ambience': 'type-ambience',
					'normal': 'type-normal'
				};
				return classMap[boxType] || 'type-normal';
			},
			
			onAvatarError(index) {
				this.$set(this.charResults[index], 'avatar', this.defaultAvatar);
			},
			
			onAvatarListError(boxIndex, charIndex) {
				this.$set(this.boxResults[boxIndex].characters[charIndex], 'avatar', this.defaultAvatar);
			},
			
			onModalAvatarError(index) {
				this.$set(this.modalBoxCharacters[index], 'avatar', this.defaultAvatar);
			},
			
			// 卡片相关方法
		formatDate(dateStr) {
			if (!dateStr) return '未知';
			if (/^\d{8}$/.test(dateStr)) {
				const year = dateStr.substring(0, 4);
				const month = dateStr.substring(4, 6);
				const day = dateStr.substring(6, 8);
				return `${year}年${month}月${day}日`;
			}
			if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
				const parts = dateStr.split('-');
				return `${parts[0]}年${parts[1]}月${parts[2]}日`;
			}
			return dateStr;
		},
		
		previewBoxImage(imageUrl) {
			if (!imageUrl) return;
			uni.previewImage({
				urls: [imageUrl],
				current: imageUrl
			});
		},
		
		onBoxImageLoad(result, event) {
			const { height } = event.detail;
			if (height > 150) {
				this.$set(result, 'showExpandBtn', true);
				this.$set(result, 'isImageExpanded', false);
			}
		},
		
		toggleImageExpand(result) {
			this.$set(result, 'isImageExpanded', !result.isImageExpanded);
		},
		
		onBoxImageError(boxId) {
			console.error(`盒号 ${boxId} 图片加载失败`);
		},
		
		// 扫码处理
		startScan() {
			// #ifdef MP-WEIXIN
			wx.requirePrivacyAuthorize({
				success: () => { this.doStartScan(); },
				fail: () => { this.onPrivacyCancel(); }
			});
			// #endif
			// #ifndef MP-WEIXIN
			this.doStartScan();
			// #endif
		},

		// 实际扫码
		doStartScan() {
			uni.scanCode({
				scanType: ['barCode'],
				success: (res) => {
					if (res && res.result) this.handleScannedBarcode(res.result);
				},
				fail: (err) => {
					if (err && err.errMsg && err.errMsg.indexOf('cancel') === -1) {
						uni.showToast({ title: '扫描失败', icon: 'none' });
					}
				}
			});
		},

		// 同意隐私协议（官方按钮回调）
		onPrivacyConfirm() {
			this.showPrivacyModal = false;
			if (this.pendingScanAction) {
				this.pendingScanAction = false;
				this.doStartScan();
			}
		},

		onPrivacyCancel() {
			this.showPrivacyModal = false;
			this.pendingScanAction = false;
			uni.showToast({ title: '需要同意隐私协议才能使用扫描功能', icon: 'none' });
		},

		// 构建 条码->盒号 映射（来自 characterData 的 barcode/barcodes 字段）
		buildBarcodeMap() {
			const map = {};
			const data = this.characterData || [];
			data.forEach(box => {
				const bid = String(box.Box_id);
				if (box.barcode) map[String(box.barcode)] = bid;
				if (Array.isArray(box.barcodes)) {
					box.barcodes.forEach(b => { map[String(b)] = bid; });
				}
			});
			this.barcodeMap = map;
			return map;
		},

		// 处理扫描到的条码
		handleScannedBarcode(barcode) {
			if (!barcode) return;
			const map = this.buildBarcodeMap();
			const boxId = map[String(barcode)];
			if (boxId) {
				this.searchType = 'box';
				this.searchText = boxId;
				this.syncQueryField();
				this.handleSearch();
				uni.showToast({ title: '已查询盒号 ' + boxId, icon: 'none' });
			} else {
				this.showQuestionnaire(barcode);
			}
		},

		// 点击盒内干员 -> 展示该干员出现在的其他盒号
		// 盒详情里点「通行证卡面」→ 跳 Next 版单张预览
		// 只带名字 + 盒号：预览不算抽卡次数，也不进抽卡流程
		openPassportPreview(name, boxId) {
			const n = String(name || '').trim();
			if (!n) return;
			// 没有立绘素材的干员（ACE / 博士 / 愚人节单领等）跳过，不打开空卡面
			if (!artExists(n)) { uni.showToast({ title: '该干员暂无有效卡面', icon: 'none' }); return; }
			const q = ['preview=1', 'char=' + encodeURIComponent(n)];
			if (boxId) q.push('box=' + encodeURIComponent(String(boxId)));
			uni.navigateTo({
				url: '/packageB/pages/gacha_next/gacha_next?' + q.join('&'),
				fail() { uni.showToast({ title: '打不开卡面预览', icon: 'none' }); }
			});
		},
		// 盒号卡片头部「本盒卡面」：进 Next 预览页，可选本盒内全部可预览干员
		openBoxPassport(boxId, boxType) {
			const id = String(boxId || '').trim();
			if (!id) return;
			if (!this.supportsPassportPreview(boxType)) {
				uni.showToast({ title: '该类型盒号暂不支持通行证卡面', icon: 'none' });
				return;
			}
			uni.navigateTo({
				url: '/packageB/pages/gacha_next/gacha_next?preview=1&roster=1&box=' + encodeURIComponent(id),
				fail() { uni.showToast({ title: '打不开卡面预览', icon: 'none' }); }
			});
		},
		/* 干员查询结果卡片的「查看通行证卡面」：直接看第一盒可预览的，
		   其它盒在预览页用左右按钮切；未适配的盒（音律联觉/单领等）自动跳过 */
		openPassportPreviewForChar(result) {
			const name = String((result && result.characterName) || '').trim();
			if (!name) return;
			if (!artExists(name)) { uni.showToast({ title: '该干员暂无有效卡面', icon: 'none' }); return; }
			const ids = (result && result.boxIds) || [];
			let first = '';
			for (let i = 0; i < ids.length; i++) {
				const b = (this.characterData || []).find(x => String(x.Box_id) === String(ids[i]));
				if (b && this.supportsPassportPreview(b.Box_type)) { first = ids[i]; break; }
			}
			if (!first) {
				uni.showToast({ title: '所在盒号暂未适配通行证卡面', icon: 'none' });
				return;
			}
			this.openPassportPreview(name, first);
		},
		hasPassportArt(name) {
			return artExists(name);
		},
		boxHasFavoriteChar(box) {
			if (!box) return false;
			for (let i = 1; i <= 20; i++) {
				const c = box['character' + i];
				const nm = typeof c === 'string' ? c : (c && c.name);
				if (nm && this.favoriteCharacterNames.includes(String(nm).trim())) return true;
			}
			return false;
		},

		/* 哪些盒能出「通行证卡面」入口 —— 只有常规款 / 联动款。
		   其余三类都是另一套东西，拿常规模板画就是错的：
		   - whitelist 白名单凭证、special 特别通行认证：一人一卡，没有精一精二之分
		   - ambience 音律联觉通行证：纯中文盒号，票芯、配色、编号规则全不同
		   类型字段缺失时按 getBoxTypeText() 的兜底当常规款（老数据没有 type）。 */
		supportsPassportPreview(boxType) {
			const t = String(boxType || '').trim().toLowerCase();
			if (!t) return true;
			return t === 'normal' || t === 'cooperation';
		},

		onCharacterInBoxClick(charName, boxId) {
			if (!charName) return;
			const target = String(charName).trim().toLowerCase();
			const list = [];
			(this.characterData || []).forEach(box => {
				if (String(box.Box_id) === String(boxId)) return;
				for (let i = 1; i <= 10; i++) {
					const c = box['character' + i];
					let nm = '';
					if (typeof c === 'string') nm = c;
					else if (c && c.name) nm = c.name;
					if (nm && nm.trim().toLowerCase() === target) { list.push(String(box.Box_id)); break; }
				}
			});
			this.charBoxesName = charName;
			this.charBoxesList = list;
			this.showCharBoxesModal = true;
		},

		openOtherBox(boxId) {
			this.showCharBoxesModal = false;
			this.showBoxDetail(boxId);
		},

		closeCharBoxesModal() {
			this.showCharBoxesModal = false;
		},

		// 条码未收录：直接提交到服务端审核队列（不再跳腾讯问卷）
		showQuestionnaire(barcode) {
			askBarcodeSubmit(barcode);
		},

		goToBoxFeedback(boxId) {
			uni.navigateTo({
				url: `/pages/box_feedback_new/box_feedback_new?boxId=${encodeURIComponent(boxId)}`
			});
		},
		
		showBoxDetail(boxId, navIds) {
			this.boxDetailNavIds = Array.isArray(navIds) ? navIds.slice() : [];
			const boxData = this.characterData.find(box => box.Box_id === boxId);
			if (boxData) {
				const result = {
					boxId: boxData.Box_id,
					boxType: boxData.Box_type,
					Box_ImageUrl: boxData.Box_ImageUrl,
					release_date: boxData.release_date,
					retail_price: boxData.retail_price,
					type: boxData.type,
					replicate: boxData.replicate,
					replicate_date: boxData.replicate_date,
					replicate_date_01: boxData.replicate_date_01 || '',
					replicate_date_02: boxData.replicate_date_02 || '',
					replicate_date_03: boxData.replicate_date_03 || '',
					replicate_date_04: boxData.replicate_date_04 || '',
					replicate_date_05: boxData.replicate_date_05 || '',
					characters: this.getBoxCharacters(boxData),
					isImageExpanded: false,
					showExpandBtn: false
				};
				this.selectedBox = result;
				this.showBoxDetailModal = true;
			} else {
				uni.showToast({
					title: '未找到盒号数据',
					icon: 'none'
				});
			}
		},
		
		closeBoxDetail() {
			this.showBoxDetailModal = false;
			this.selectedBox = null;
			this.boxDetailNavIds = [];
		},
		boxDetailStep(delta) {
			const list = this.boxDetailNavIds || [];
			if (list.length < 2) return;
			const next = this.boxDetailNavIdx + delta;
			if (next < 0 || next >= list.length) return;
			this.showBoxDetail(list[next], list);
		},
		
		// 获取复刻记录列表
		getReplicateRecords(box) {
			if (!box) return [];
			const records = [];
			if (box.replicate_date) {
				records.push(box.replicate_date + ' 第一次复刻');
			}
			const extras = ['replicate_date_01', 'replicate_date_02', 'replicate_date_03', 'replicate_date_04', 'replicate_date_05'];
			for (let i = 0; i < extras.length; i++) {
				const key = extras[i];
				if (box[key]) {
					records.push(box[key] + ' 第' + this.toChineseOrdinal(i + 2) + '次复刻');
				}
			}
			return records;
		},

		// 数字转中文序数
		toChineseOrdinal(n) {
			const map = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
			return map[n] || String(n);
		},

		getBoxCharacters(box) {
			const characters = [];
			for (let i = 1; i <= 10; i++) {
				const charKey = `character${i}`;
				if (box[charKey]) {
					let characterName = '';
					let avatar = '';
					let nolyELITE1 = false;
					let hotcharacter = false;
					
					if (typeof box[charKey] === 'string') {
						characterName = box[charKey];
						avatar = '';
					} else if (typeof box[charKey] === 'object') {
						characterName = box[charKey].name || '';
						avatar = box[charKey].imageUrl || box[charKey].avatar || '';
						nolyELITE1 = box[charKey].nolyELITE1 || false;
						hotcharacter = box[charKey].hotcharacter || false;
					}
					
					if (characterName && characterName.trim()) {
						characters.push({
							name: characterName.trim(),
							avatar: avatar,
							nolyELITE1: nolyELITE1,
							hotcharacter: hotcharacter,
							_avatarCtx: boxCtx(box)
						});
					}
				}
			}
			return characters;
		},
		
		// 收藏相关方法
			loadFavorites() {
				try {
					this.favoriteBoxIds = uni.getStorageSync('favoriteBoxIds') || [];
					this.favoriteCharacterNames = uni.getStorageSync('favoriteCharacterNames') || [];
				} catch (error) {
					this.logError(error);
					this.favoriteBoxIds = [];
					this.favoriteCharacterNames = [];
				}
			},

			/* ---------------- 查询记录（本地，7 天自动过期） ---------------- */
			loadSearchHistory() {
				let list = [];
				try { list = uni.getStorageSync(SEARCH_HISTORY_KEY) || []; } catch (e) { list = []; }
				if (!Array.isArray(list)) list = [];
				const cutoff = Date.now() - SEARCH_HISTORY_DAYS * 86400000;
				const clean = [];
				list.forEach((it) => {
					if (!it || typeof it !== 'object') return;
					const q = String(it.q || '').trim();
					const at = Number(it.at) || 0;
					if (!q || !at || at < cutoff) return;
					clean.push({ type: it.type === 'box' ? 'box' : 'character', q, at });
				});
				// 去重：同类型 + 同关键词只保留最新一条
				const seen = Object.create(null);
				const dedup = [];
				clean.forEach((it) => {
					const k = it.type + '|' + it.q.toLowerCase();
					if (seen[k]) return;
					seen[k] = 1;
					dedup.push(it);
				});
				const next = dedup.slice(0, SEARCH_HISTORY_MAX);
				this.searchHistory = next;
				try { uni.setStorageSync(SEARCH_HISTORY_KEY, next); } catch (e) { /* 写不进去不阻塞搜索 */ }
			},

			recordSearchHistory(type, keyword) {
				const q = String(keyword || '').trim();
				if (!q) return;
				const t = type === 'box' ? 'box' : 'character';
				const now = Date.now();
				const cutoff = now - SEARCH_HISTORY_DAYS * 86400000;
				const rest = (this.searchHistory || []).filter((it) => (
					it && it.q && it.at >= cutoff && !(it.type === t && String(it.q).toLowerCase() === q.toLowerCase())
				));
				const next = [{ type: t, q, at: now }].concat(rest).slice(0, SEARCH_HISTORY_MAX);
				this.searchHistory = next;
				try { uni.setStorageSync(SEARCH_HISTORY_KEY, next); } catch (e) { /* 忽略 */ }
			},

			useSearchHistory(item) {
				if (!item || !item.q) return;
				this.showSearchSuggestions = false;
				if (item.type === 'box') {
					this.boxQuery = item.q;
					this.mobilePane = 'box';
					this.activeField = 'box';
					this.searchType = 'box';
					this.searchText = item.q;
					this.searchBox();
				} else {
					this.charQuery = item.q;
					this.mobilePane = 'character';
					this.activeField = 'character';
					this.searchType = 'character';
					this.searchText = item.q;
					this.searchCharacter();
				}
			},

			clearSearchHistory() {
				if (!this.searchHistory || !this.searchHistory.length) return;
				uni.showModal({
					title: '清空查询记录',
					content: '确定清空最近的查询记录吗？',
					confirmText: '清空',
					success: (res) => {
						if (!res.confirm) return;
						this.searchHistory = [];
						try { uni.removeStorageSync(SEARCH_HISTORY_KEY); } catch (e) { /* 忽略 */ }
						uni.showToast({ title: '查询记录已清空', icon: 'success' });
					}
				});
			},

			// 登录微信后把收藏与账号合并（未登录直接跳过）
			async syncAccountFavorites() {
				if (!isMpLoggedIn()) return;
				try {
					const r = await syncFavoritesWithAccount('ak', this.favoriteBoxIds, this.favoriteCharacterNames);
					if (r && r.ok && r.changed) {
						this.favoriteBoxIds = r.boxIds;
						this.favoriteCharacterNames = r.charNames;
						try {
							uni.setStorageSync('favoriteBoxIds', this.favoriteBoxIds);
							uni.setStorageSync('favoriteCharacterNames', this.favoriteCharacterNames);
						} catch (e) { /* 忽略 */ }
					}
				} catch (e) { this.logError(e, 'Search.syncAccountFavorites'); }
			},

			pushAccountFavorites() {
				if (!isMpLoggedIn()) return;
				pushFavoritesToAccount('ak', this.favoriteBoxIds, this.favoriteCharacterNames);
			},
			
			toggleFavorite(boxId) {
				try {
					const index = this.favoriteBoxIds.indexOf(boxId);
					if (index > -1) {
						this.favoriteBoxIds.splice(index, 1);
						uni.showToast({
							title: '已取消收藏',
							icon: 'success'
						});
					} else {
						this.favoriteBoxIds.push(boxId);
						uni.showToast({
							title: '收藏成功',
							icon: 'success'
						});
					}
					uni.setStorageSync('favoriteBoxIds', this.favoriteBoxIds);
					this.pushAccountFavorites();
					this.$forceUpdate();
				} catch (error) {
					this.logError(error);
					uni.showToast({
						title: '操作失败',
						icon: 'none'
					});
				}
			},
			
			isFavorite(boxId) {
				return this.favoriteBoxIds.includes(boxId);
			},
			
			toggleFavoriteCharacter(characterName) {
				try {
					const index = this.favoriteCharacterNames.indexOf(characterName);
					if (index > -1) {
						this.favoriteCharacterNames.splice(index, 1);
						uni.showToast({
							title: '已取消收藏',
							icon: 'success'
						});
					} else {
						this.favoriteCharacterNames.push(characterName);
						uni.showToast({
							title: '收藏成功',
							icon: 'success'
						});
					}
					uni.setStorageSync('favoriteCharacterNames', this.favoriteCharacterNames);
					this.pushAccountFavorites();
					this.$forceUpdate();
				} catch (error) {
					this.logError(error);
					uni.showToast({
						title: '操作失败',
						icon: 'none'
					});
				}
			},
			
			toggleFavoriteCharacterDirectly(characterName) {
				this.toggleFavoriteCharacter(characterName);
			},
			
			isFavoriteCharacter(characterName) {
				return this.favoriteCharacterNames.includes(characterName);
			},
			
			selectAllCharacters() {
				if (this.isAllSelected) {
					this.modalBoxCharacters.forEach(character => {
						const index = this.favoriteCharacterNames.indexOf(character.name);
						if (index > -1) {
							this.favoriteCharacterNames.splice(index, 1);
						}
					});
					uni.showToast({
						title: '已取消全选',
						icon: 'success'
					});
				} else {
					this.modalBoxCharacters.forEach(character => {
						if (!this.favoriteCharacterNames.includes(character.name)) {
							this.favoriteCharacterNames.push(character.name);
						}
					});
					uni.showToast({
						title: '已全选',
						icon: 'success'
					});
				}
				uni.setStorageSync('favoriteCharacterNames', this.favoriteCharacterNames);
				this.pushAccountFavorites();
				this.$forceUpdate();
			},
			
			// 模态框相关方法
			goToBoxInfo(boxId) {
				uni.navigateTo({
					url: `/pages/box_info/box_info?boxId=${encodeURIComponent(boxId)}`
				});
			},
			
			handleViewBoxData(characterName, boxIds) {
				if (boxIds.length === 1) {
					this.goToBoxInfo(boxIds[0]);
					return;
				}
				this.showBoxSelectionModal = true;
				this.modalTitle = `选择 ${characterName} 所在的盒号`;
				this.modalBoxList = this.getBoxDetails(boxIds);
			},
			
			openBoxCharactersModal(boxId, characters) {
				this.showBoxCharactersModal = true;
				this.currentBoxId = boxId;
				this.modalBoxCharacters = characters;
			},
			
			hideBoxCharactersModal() {
				this.showBoxCharactersModal = false;
				this.currentBoxId = '';
				this.modalBoxCharacters = [];
			},
			
			getBoxDetails(boxIds) {
				return boxIds.map(boxId => {
					const box = this.characterData.find(item => item.Box_id === boxId);
					if (box) {
						const characters = [];
						for (let i = 1; i <= 10; i++) {
							const charKey = `character${i}`;
							if (box[charKey]) {
								let characterName = '';
								if (typeof box[charKey] === 'string') {
									characterName = box[charKey];
								} else if (box[charKey].name) {
									characterName = box[charKey].name;
								}
								if (characterName && characterName.trim()) {
									characters.push({
										name: characterName
									});
								}
							}
						}
						return {
							boxId: boxId,
							boxType: box.Box_type || 'normal',
							characters: characters
						};
					}
					return {
						boxId: boxId,
						boxType: 'normal',
						characters: []
					};
				});
			},
			
			selectBox(boxId) {
				this.hideBoxSelectionModal();
				this.goToBoxInfo(boxId);
			},
			
			hideBoxSelectionModal() {
				this.showBoxSelectionModal = false;
				this.modalTitle = '';
				this.modalBoxList = [];
			},
			
			// 数据加载方法
			loadSearchSettings() {
				try {
					const enableEnglishSearch = uni.getStorageSync('enableEnglishSearch');
					const enableJapaneseSearch = uni.getStorageSync('enableJapaneseSearch');
					const enableNicknameSearch = uni.getStorageSync('enableNicknameSearch');
					const customSearchWords = uni.getStorageSync('customSearchWords');
					
					// 通行证上印的全是英文名，所以「英文搜索」默认就得是开的 ——
					// 只有用户自己明确关过（存过 'false'）才关。老逻辑是「没存过就当关」，
					// 结果搜 Ash / Amiya 什么都搜不到，看着像功能没做。
					const enSet = enableEnglishSearch !== '' && enableEnglishSearch !== undefined && enableEnglishSearch !== null;
					this.enableEnglishSearch = enSet
						? (enableEnglishSearch === 'true' || enableEnglishSearch === true)
						: true;
					this.enableJapaneseSearch = enableJapaneseSearch === 'true' || enableJapaneseSearch === true;
					this.enableNicknameSearch = enableNicknameSearch === 'true' || enableNicknameSearch === true;
					
					this.customSearchWords = customSearchWords || [];
					
					console.log('加载搜索设置:', {
						english: this.enableEnglishSearch,
						japanese: this.enableJapaneseSearch,
						nickname: this.enableNicknameSearch,
						customWordsCount: this.customSearchWords.length
					});
					
				} catch (e) {
					this.logError(e);
					console.error('加载搜索设置失败:', e);
					// 设置默认值（英文默认开，理由同上）
					this.enableEnglishSearch = true;
					this.enableJapaneseSearch = false;
					this.enableNicknameSearch = false;
					this.customSearchWords = [];
				}
			},
			
			async loadLocalData() {
				try {
					const data = uni.getStorageSync('arknightsData');
					const localUpdateTime = uni.getStorageSync('localUpdateTime');
					const cloudUpdateTime = uni.getStorageSync('cloudUpdateTime');
					const version = uni.getStorageSync('dataVersion');
					const url = uni.getStorageSync('dataUrl');
					const enableGuessData = uni.getStorageSync('enableGuessData');
					// 正式数据上线后清掉重复的预测盒号
					pruneStoredGuessData();
					const guessData = uni.getStorageSync('guessData');
					
					let allData = [];
					if (data && Array.isArray(data) && data.length > 0) {
						allData = [...data];
						this.dataStatusMessage = `已加载本地数据 (${data.length} 个盒号)`;
					}
					
					if (enableGuessData === 'true' && guessData && Array.isArray(guessData) && guessData.length > 0) {
						const mergedGuess = mergeGuessData(allData, guessData);
						allData = mergedGuess.data;
						this.dataStatusMessage += ` + 预测数据 (${mergedGuess.added} 个盒号)`;
					}
					
					if (allData.length > 0) {
						this.characterData = allData;
						this.localUpdateTime = localUpdateTime || '';
						this.cloudUpdateTime = cloudUpdateTime || '';
						this.currentVersion = version || '';
						this.dataUrl = url || '';
						
						// 更新日期选项
						this.updateDateOptions();
						
						if (this.shouldAutoSearch && this.characterData.length > 0) {
							setTimeout(() => {
								this.handleSearch();
								this.shouldAutoSearch = false;
							}, 500);
						}
						
						if (!this.currentVersion) {
							this.checkForUpdates();
						} else {
							setTimeout(() => {
								this.checkForUpdates();
							}, 1000);
						}
					} else {
						this.dataStatusMessage = '正在获取数据信息...';
						setTimeout(() => {
							this.checkForUpdates();
						}, 2000);
					}
				} catch (e) {
					this.logError(e);
					console.error('加载本地数据失败:', e);
					this.dataStatusMessage = '加载本地数据失败，正在尝试获取最新数据...';
					setTimeout(() => {
						this.checkForUpdates();
					}, 2000);
				}
			},
			
			async checkForUpdates() {
				try {
					this.dataStatusMessage = '正在检查更新...';
					
					const versionInfo = await this.getDataUrlFromMinapp();
					console.log('获取到的版本信息:', versionInfo);
					
					this.dataUrl = versionInfo.url;
					this.cloudUpdateTime = versionInfo.cloudUpdateTime;
					this.latestVersion = versionInfo.version;

					uni.setStorageSync('cloudUpdateTime', this.cloudUpdateTime);

					const localVersion = uni.getStorageSync('dataVersion');
					console.log('本地版本:', localVersion, '云端版本:', this.latestVersion);
					
					if (!localVersion || localVersion !== this.latestVersion) {
						this.dataStatusMessage = `发现新版本数据 (${this.latestVersion})，请点击按钮手动更新,更新会消耗一定流量，建议WI-FI下更新`;
					} else {
						this.currentVersion = localVersion;
						this.dataStatusMessage = `数据已是最新版本 (${this.currentVersion})`;
						if (this.characterData.length === 0) {
							this.downloadData();
						}
					}
				} catch (error) {
					this.logError(error);
					console.error('检查更新失败:', error);
					this.dataStatusMessage = '检查更新失败，使用备用URL';
					
					this.dataUrl = 'https://raw.githubusercontent.com/awadwd/arknights-authorization-data/refs/heads/main/Box_Id.json';
					
					if (!this.currentVersion) {
						this.currentVersion = '未知版本';
					}
					
					if (this.characterData.length === 0) {
						this.downloadData();
					}
				}
			},
			
			// 下载数据 - 多源降级策略
			// 优先级：知晓云 → GitCode Raw → jsDelivr CDN → GitHub Raw → 固定死链接
			async downloadData() {
				// 1. 获取版本信息（以知晓云为主）
				if (!this.latestVersion) {
					try {
						const versionInfo = await this.getDataUrlFromMinapp();
						this.dataUrl = versionInfo.url;
						this.latestVersion = versionInfo.version;
						this.cloudUpdateTime = versionInfo.cloudUpdateTime || this.cloudUpdateTime;
					} catch (error) {
						this.logError(error);
						console.error('获取数据URL失败:', error);
						this.dataUrl = 'https://raw.githubusercontent.com/awadwd/arknights-authorization-data/refs/heads/main/Box_Id.json';
						this.latestVersion = this.latestVersion || '未知版本';
					}
				}

				if (!this.dataUrl) {
					this.dataUrl = 'https://raw.githubusercontent.com/awadwd/arknights-authorization-data/refs/heads/main/Box_Id.json';
				}

				// 2. 构建多源列表（本地/自定义数据激活时返回空列表，禁止远程下载）
				const sourceList = this.buildDataSourceList(this.dataUrl);
				if (!sourceList.length) {
					this.dataStatusMessage = '当前使用本地/自定义数据，已跳过远程下载';
					return;
				}
				// 增量更新快路径：先探服务端版本 —— 没变直接用本地缓存，变了只拉差异记录
				// 任何一步不满足（无缓存 / 接口不可用 / 拉取失败）都会返回 null，自然落回下面的完整包下载
				try {
					const _inc = await boxDataSync.ensure();
					if (_inc && _inc.data && _inc.data.length) {
						console.log('[增量更新] ' + _inc.source + '，' + _inc.data.length + ' 个盒号');
						this.dataStatusMessage = '数据已是最新';
						await this.handleSearchDownloadSuccess(_inc.data, _inc.source);
						return;
					}
				} catch (_incErr) {
					this.logError(_incErr);
					console.warn('[增量更新] 降级为完整包下载:', _incErr);
				}
				this.dataStatusMessage = '正在下载干员数据...';

				// 3. 统一走 boxLoader：本地原始缓存 → 自建接口 → 兜底源。
				//    这里原来自己按 jsDelivr → raw 串源，这两个域在微信里经常不在
				//    request 合法域名里，没配就 600002，请求根本没发出去也算一次失败。
				if (sourceList.length) {
					try {
						const boxed = await loadBoxes();
						if (boxed && Array.isArray(boxed.data) && boxed.data.length) {
							await this.handleSearchDownloadSuccess(boxed.data, boxed.source);
							return;
						}
					} catch (boxErr) {
						this.logError(boxErr);
						console.warn('[下载数据] boxLoader 失败:', boxErr && boxErr.message);
					}
				}

				// 4. 所有源都失败
				this.dataStatusMessage = '下载失败，所有数据源均不可用';
				if (this.characterData.length === 0) {
					setTimeout(() => {
						uni.showModal({
							title: '网络错误',
							content: '无法下载干员数据，请检查网络连接后重试',
							showCancel: false
						});
					}, 500);
				}
			},

			
			// 构建数据源列表
			buildDataSourceList(primaryUrl) {
				const sources = [];
				// 本地/自定义数据激活时，禁止从远程获取 box_id.json
				try {
					const ds = uni.getStorageSync('dataSource');
					if (ds === 'local' || ds === 'custom') return sources;
				} catch (e) { this.logError(e); }
				const githubRepo = 'awadwd/arknights-authorization-data';
				const boxFile = 'Box_Id.json';
				
				// #ifdef H5
				if (primaryUrl.includes('raw.gitcode.com')) {
					sources.push({ name: 'GitCode(H5代理)', url: primaryUrl.replace('https://raw.gitcode.com', '/gitcode') });
				} else {
					sources.push({ name: '知晓云', url: primaryUrl });
				}
				// #endif
				
				// #ifndef H5
				if (primaryUrl.includes('gitcode.com')) {
					sources.push({ name: 'GitCode', url: primaryUrl });
				}
				// 兜底只留两个源：原来这里塞了三条指向同一个 raw 域的重复链，
				// 一次失败会把同一个域名刷三四遍，全部计入网络请求失败率。
				sources.push({ name: 'jsDelivr(CDN)', url: 'https://cdn.jsdelivr.net/gh/' + githubRepo + '@main/' + boxFile });
				sources.push({ name: 'GitHub Raw', url: 'https://raw.githubusercontent.com/' + githubRepo + '/main/' + boxFile });
				// #endif
				
				// 不再追加「GitCode(备用)」：它其实就是上面那条 GitHub Raw 的同一个域，
				// 重复一次只会多一次必然失败的重试。
				

				
				// 读取用户在设置页保存的数据源顺序，按用户偏好重排备选源
				try {
					const order = uni.getStorageSync('dataSourceOrder');
					if (Array.isArray(order) && order.length) {
						const orderMap = { 'knowCloud':0, 'domestic':1, 'github':2, 'local':3, 'custom':4 };
						const orderIdx = v => (orderMap[v] !== undefined ? orderMap[v] : 99);
						const bucket = { knowCloud:[], domestic:[], github:[], local:[], custom:[] };
						sources.forEach(s => {
							let k = 'github';
							if (s.name === '知晓云') k = 'knowCloud';
							else if (s.name.startsWith('GitCode')) k = 'domestic';
							else if (s.name === 'jsDelivr(CDN)' || s.name === 'GitHub Raw') k = 'github';
							else if (s.name.includes('GitHub')) k = 'github';
							(bucket[k] = bucket[k] || []).push(s);
						});
						const sortedKeys = order.slice().sort((a,b) => orderIdx(a) - orderIdx(b));
						const reordered = [];
						sortedKeys.forEach(k => { (bucket[k]||[]).forEach(s => reordered.push(s)); });
						sources.splice(0, sources.length, ...reordered);
					}
				} catch (e) {
					this.logError(e);
					
				}
				
				// 自建接口永远排第一：GitCode 是没同步的旧仓、jsDelivr 的 cdn 入口对 @main
				// 有 12 小时缓存，先试它们会把旧的千岛价重新写回本地。放在这里 unshift，
				// 是为了让它不被上面那段「按用户顺序重排」挪到后面。
				if (sources.length) {
					sources.unshift({ name: '自建接口', url: boxDataSync.SELF_HOSTED_BASE + '/api/box-data/records?all=1' });
				}
				
				return sources;
			},
			
			// 尝试从单个源下载
			tryDownloadFromSource(url) {
				return new Promise((resolve, reject) => {
					uni.request({
						url: url,
						method: 'GET',
						timeout: 30000,
						success: (res) => {
							if (res.statusCode === 200) {
								let data = res.data;
								if (typeof data === 'string') {
									try { data = JSON.parse(data); } catch (e) {
										this.logError(e);
										reject(new Error('JSON解析失败')); return; 
									}
								}
								// 自建接口返回 { ok, version, records: {盒号: 记录} }，转成数组
								if (data && !Array.isArray(data) && data.records && typeof data.records === 'object') {
									const recs = data.records;
									data = Object.keys(recs).map(function (k) { return recs[k]; });
								}
								if (Array.isArray(data)) { resolve(data); } else { reject(new Error('数据格式不正确')); }
							} else if (res.statusCode === 429) {
								reject(new Error('429 Rate Limited'));
							} else {
								reject(new Error('HTTP ' + res.statusCode));
							}
						},
						fail: (err) => reject(err)
					});
				});
			},
			
			// 处理下载成功
			async handleSearchDownloadSuccess(rawData, sourceName) {
				boxDataSync.adopt(rawData, this.latestVersion);
				const cleanedData = rawData.map(box => {
					const cleanedBox = {};
					for (const key in box) {
						if (key === 'Box_id') { cleanedBox[key] = String(box[key] || ''); }
						else if (key.startsWith('character')) { cleanedBox[key] = box[key]; }
						else { cleanedBox[key] = String(box[key] || ''); }
					}
					return cleanedBox;
				});
				
				this.characterData = cleanedData;
				this.currentVersion = this.latestVersion || this.currentVersion || '未知版本';
				this.updateDateOptions();
				
				uni.setStorageSync('arknightsData', cleanedData);
				const now = new Date();
					this.localUpdateTime = fmtDateTimeSec(now);
				uni.setStorageSync('localUpdateTime', this.localUpdateTime);
				uni.setStorageSync('cloudUpdateTime', this.cloudUpdateTime);
				uni.setStorageSync('dataVersion', this.currentVersion);
				uni.setStorageSync('dataUrl', this.dataUrl);
				
					this.dataStatusMessage = `数据更新成功  (${cleanedData.length} 个盒号)`;
					uni.showToast({ title: `更新成功 (${sourceName || '数据'})`, icon: 'success', duration: 2000 });
				
				if (this.shouldAutoSearch && this.characterData.length > 0) {
						setTimeout(() => { this.handleSearch(); this.shouldAutoSearch = false; }, 500);
				}
			},
			// ============= 新增：高级筛选相关方法 =============
			
			// 打开高级筛选模态框
			openAdvancedFilter() {
				this.facetExpanded = false;
				this.filterBodyHeight = 0;
				this.showAdvancedFilter = true;
				this.$nextTick(() => setTimeout(() => this.layoutFilterBody(), 60));
			},

			// 展开/收起干员属性后重新量一次高度
			toggleFacetPanel() {
				this.facetExpanded = !this.facetExpanded;
				this.filterBodyHeight = 0;
				this.$nextTick(() => setTimeout(() => this.layoutFilterBody(), 60));
			},

			/**
			 * scroll-view 在 App 端必须有确定高度才滚得动。
			 * 先让它按内容撑开，量出真实内容高度；超过卡片可用高度时再锁成固定像素高。
			 * 内容没超时保持自适应，避免弹窗永远占满 80vh。
			 */
			layoutFilterBody() {
				// 直接量卡片自身高度（已被 max-height 夹住），不用 vh 换算，避免与 webview 视口对不上
				const q = uni.createSelectorQuery();
				q.select('#afm-card').boundingClientRect();
				q.select('#afm-header').boundingClientRect();
				q.select('#afm-footer').boundingClientRect();
				q.select('#afm-body').boundingClientRect();
				q.exec((res) => {
					if (!res || !res[0] || !res[1] || !res[2] || !res[3]) return;
					const card = res[0], head = res[1], foot = res[2], body = res[3];
					// 扣掉头尾和 2px 余量，剩下才是滚动区可用高度
					// （padding 已挪到内层 .filter-scroll-inner，这里不用再扣）
					const avail = card.height - head.height - foot.height - 2;
					if (avail < 160) return;
					if (body.height > avail + 1) {
						this.filterBodyHeight = Math.floor(avail);
					}
				});
			},
			
			// 关闭高级筛选模态框
			closeAdvancedFilter() {
				this.showAdvancedFilter = false;
			},
			
			// 重置高级筛选条件
			resetAdvancedFilter() {
				this.filterYear = '';
				this.filterMonth = '';
				this.filterDay = '';
				this.filterYearIndex = 0;
				this.filterMonthIndex = 0;
				this.filterDayIndex = 0;
				this.filterReplicate = '';
				this.filterType = '';
				this.charFacets = emptyFacets();
			},
			
			// 应用高级筛选
			applyAdvancedFilter() {
				this.closeAdvancedFilter();
				if (this.hasSearched) {
					// 已搜索过：带上新条件重搜
					this.handleSearch();
				} else if (this.hasAdvancedFilter) {
					// 还没搜索过，直接点「确定」不会有结果，明确提示一下
					uni.showToast({ title: '请先输入关键词搜索', icon: 'none' });
				}
			},

			// 主筛选区「我的收藏」快捷开关：已搜索过就立即按新条件重查
			toggleFavBoxFilter() {
				this.filterFavBox = !this.filterFavBox;
				this.afterQuickFavChange();
			},
			toggleFavCharFilter() {
				this.filterFavChar = !this.filterFavChar;
				this.afterQuickFavChange();
			},
			afterQuickFavChange() {
				if (this.hasSearched && this.searchText && String(this.searchText).trim()) {
					this.handleSearch();
				}
			},


			// ===== 干员属性筛选（默认折叠） =====
			facetOptions(key) {
				return optionsOf(key, this.charFacets.prof);
			},

			facetOptionLabel(key, value) {
				return optionLabel(key, value);
			},

			toggleFacet(key, value) {
				const arr = this.charFacets[key];
				const i = arr.indexOf(value);
				if (i >= 0) arr.splice(i, 1);
				else arr.push(value);
				if (key === 'prof') {
					const valid = this.facetOptions('sub');
					this.charFacets.sub = this.charFacets.sub.filter((x) => valid.indexOf(x) >= 0);
				}
				// 已搜索过就即时重算，点一项也能马上看到结果
				this.scheduleFacetApply();
			},

			selectAllFacet(key) {
				this.charFacets[key] = this.facetOptions(key).slice();
				if (key === 'prof') {
					const valid = this.facetOptions('sub');
					this.charFacets.sub = this.charFacets.sub.filter((x) => valid.indexOf(x) >= 0);
				}
				this.scheduleFacetApply();
			},

			clearFacet(key) {
				this.charFacets[key] = [];
				this.scheduleFacetApply();
			},

			clearAllFacets() {
				this.charFacets = emptyFacets();
				this.scheduleFacetApply();
			},

			scheduleFacetApply() {
				if (this.facetApplyTimer) clearTimeout(this.facetApplyTimer);
				this.facetApplyTimer = setTimeout(() => {
					this.facetApplyTimer = null;
					if (!this.hasSearched || !String(this.searchText || '').trim()) return;
				// 直接重算，避免重复打点/弹提示
				if (this.searchType === 'character') this.searchByCharacter();
				else this.searchByBox();
				}, 260);
			},

			// 只按干员属性统计命中的干员数
			facetHitCount() {
				if (!hasFacets(this.charFacets)) return 0;
				const seen = {};
				this.characterData.forEach((box) => {
					for (let i = 1; i <= 10; i++) {
						const c = box['character' + i];
						const nm = typeof c === 'string' ? c : (c && c.name);
						if (nm && matchCharFacets(this.charFacets, nm)) seen[nm] = 1;
					}
				});
				return Object.keys(seen).length;
			},

			facetSummaryText() {
				const n = this.facetCount();
				if (!n) return '未选条件 · 选一项即可筛选';
				return '已选 ' + n + ' 项 · 命中 ' + this.facetHitCount() + ' 位干员';
			},

			facetCount() {
				let n = 0;
				this.facetGroups.forEach((g) => { n += (this.charFacets[g.key] || []).length; });
				return n;
			},


			// 盒内是否至少有一位干员满足全部属性条件
			passFacetFilter(box) {
				if (!hasFacets(this.charFacets)) return true;
				for (let i = 1; i <= 10; i++) {
					const c = box['character' + i];
					const nm = typeof c === 'string' ? c : (c && c.name);
					if (nm && matchCharFacets(this.charFacets, nm)) return true;
				}
				return false;
			},
			
			// 更新日期选项（从数据中提取年份）
			updateDateOptions() {
				// 年份选项
				const years = new Set();
				this.characterData.forEach(box => {
					if (box.release_date && box.release_date.length >= 4) {
						const year = box.release_date.substring(0, 4);
						if (year.match(/^\d{4}$/)) {
							years.add(year);
						}
					}
				});
				const sortedYears = Array.from(years).sort();
				this.yearOptions = ['全部年份', ...sortedYears];
				
				// 月份选项固定1-12
				const months = [];
				for (let i = 1; i <= 12; i++) {
					months.push(i.toString().padStart(2, '0'));
				}
				this.monthOptions = ['全部月份', ...months.map(m => m + '月')];
				
				// 日期选项固定1-31
				const days = [];
				for (let i = 1; i <= 31; i++) {
					days.push(i.toString().padStart(2, '0'));
				}
				this.dayOptions = ['全部日期', ...days.map(d => d + '日')];
			},
			
			// 年份选择器变化
			onYearChange(e) {
				this.filterYearIndex = parseInt(e.detail.value);
				if (this.filterYearIndex === 0) {
					this.filterYear = '';
				} else {
					this.filterYear = this.yearOptions[this.filterYearIndex];
				}
			},
			
			// 月份选择器变化
			onMonthChange(e) {
				this.filterMonthIndex = parseInt(e.detail.value);
				if (this.filterMonthIndex === 0) {
					this.filterMonth = '';
				} else {
					// 月份选项显示为 "05月"，提取前两位数字
					const monthText = this.monthOptions[this.filterMonthIndex];
					this.filterMonth = monthText.substring(0, 2);
				}
			},
			
			// 日期选择器变化
			onDayChange(e) {
				this.filterDayIndex = parseInt(e.detail.value);
				if (this.filterDayIndex === 0) {
					this.filterDay = '';
				} else {
					const dayText = this.dayOptions[this.filterDayIndex];
					this.filterDay = dayText.substring(0, 2);
				}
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
	
	.search-section {
		/* 手机：整块是一张卡片，内部两个 pane 一次只显示一个 */
		background-color: #fff;
		border-radius: 16rpx;
		padding: 26rpx;
		box-shadow: 0 4rpx 20rpx rgba(0, 0, 0, 0.05);
		margin-bottom: 30rpx;
		position: relative;
		overflow: visible;
		transition: all 0.3s ease;
	}

	/* 手机：单卡片，一次显示一个 pane；Windows 壳内才左右两栏 */
	.search-grid {
		display: flex;
		flex-direction: column;
		gap: 0;
	}

	.search-pane {
		/* 手机上卡片由 .search-section 承担，pane 自身不再画卡片 */
		background-color: transparent;
		border-radius: 0;
		padding: 0;
		box-shadow: none;
	}

	.pane-head {
		/* 手机端标题由顶部 tab 承担，不再重复显示 */
		display: none;
		align-items: baseline;
		gap: 14rpx;
		margin-bottom: 18rpx;
	}

	.pane-title {
		font-size: 30rpx;
		font-weight: 600;
		color: #2b3138;
	}

	.pane-sub {
		font-size: 22rpx;
		color: #9aa3ad;
	}

	.pane-search {
		position: relative;
		/* 建议遮罩是 fixed/z-index:999，输入行必须压在它上面，否则点“查询”只会关掉建议 */
		z-index: 1001;
		display: flex;
		flex-direction: row;
		flex-wrap: wrap;
		align-items: center;
		gap: 16rpx;
	}

	/* 输入框 + 下拉的公共容器：下拉相对它定位，宽度天然等于输入框 */
	.pane-search .input-wrap {
		position: relative;
		flex: 1 1 auto;
		min-width: 0;
		z-index: 1002;
	}

	.pane-search .search-input-container {
		width: 100%;
		flex: none;
	}

	/* 建议遮罩是 .pane-search 的子节点（fixed + z-index:999），
	   输入框/按钮必须显式抬到它上面，否则输入后第一次点“查询”只会关掉建议 */
	.pane-search .search-input-container,
	.pane-search .search-btn,
	.pane-search .scan-btn-icon {
		position: relative;
		z-index: 1002;
	}

	.pane-search .suggestions-dropdown {
		z-index: 1003;
	}

	/* 建议下拉挂在输入框正下方：left/right 相对 .input-wrap，宽度与输入框严格一致；
	   既不再把结果区往下顶，也不会像以前那样铺满整行把「查询」键盖住 */
	.pane-search .suggestions-dropdown {
		position: absolute;
		top: calc(100% + 10rpx);
		left: 0;
		right: 0;
		margin-top: 0;
		max-height: none;
		z-index: 1000;
	}

	.pane-tips {
		margin-top: 14rpx;
	}

	.pane-body {
		margin-top: 20rpx;
	}

	.pane-body .result-item {
		margin-bottom: 20rpx;
	}

	.pane-body .result-item:last-child {
		margin-bottom: 0;
		border-bottom: none;
	}

	.pane-state {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 10rpx;
		padding: 40rpx 20rpx;
		text-align: center;
	}

	.pane-state.idle {
		padding: 64rpx 20rpx;
	}

	.pane-state-text {
		font-size: 24rpx;
		color: #9aa3ad;
	}

	.footer-hint {
		font-size: 22rpx;
		color: #9aa3ad;
	}
	
	.search-section.collapsed {
		padding: 0;
		margin-bottom: 0;
		height: 0;
	}
	
	.search-row {
		display: flex;
		align-items: center;
		margin-bottom: 30rpx;
		gap: 20rpx;
	}

	/* 两个独立搜索框：左标签 + 输入 + 查询 */
	.search-field {
		display: flex;
		align-items: center;
		gap: 18rpx;
		margin-bottom: 22rpx;
	}

	.search-field:last-of-type {
		margin-bottom: 0;
	}

	.search-field-head {
		display: flex;
		flex-direction: column;
		flex: 0 0 auto;
		width: 128rpx;
	}

	.search-field-label {
		font-size: 28rpx;
		font-weight: 600;
		line-height: 1.3;
		color: #2b3138;
	}

	.search-field-hint {
		font-size: 20rpx;
		line-height: 1.4;
		color: #9aa3ad;
	}

	.search-field.active .search-field-label {
		color: #409EFF;
	}

	.search-prefix {
		font-size: 24rpx;
		color: #9aa3ad;
		margin-right: 14rpx;
	}

	.field-btn {
		/* 手机：查询按钮换行占满，和之前单栏一致 */
		width: 100%;
		min-width: 0;
		flex: 0 0 100%;
		margin: 0;
		padding: 20rpx 0;
		font-size: 28rpx;
	}

	/* 工具条：筛选按钮固定在双栏上方，不要被结果挤到页面底部 */
	.search-toolbar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16rpx;
		margin-bottom: 18rpx;
	}

	/* 手机端用 tab 切换；提示语只对 Windows 双栏有意义 */
	.pane-tabs {
		display: flex;
		flex: 1;
		gap: 12rpx;
		min-width: 0;
	}

	.pane-tab {
		flex: 1;
		text-align: center;
		background-color: #f0f0f0;
		color: #666;
		font-size: 24rpx;
		border-radius: 10rpx;
		padding: 14rpx 0;
		font-weight: 500;
		transition: all 0.3s ease;
	}

	.pane-tab.active {
		background-color: #409EFF;
		color: #fff;
	}

	.pane-tab:active {
		transform: scale(0.98);
	}

	/* 工具栏里的识卡查询入口：图标 + 文字，高度与筛选按钮一致 */
	.toolbar-ocr-btn {
		display: flex;
		flex-direction: row;
		align-items: center;
		justify-content: center;
		flex: 0 0 auto;
		margin: 0 0 0 auto;
		height: 60rpx;
		padding: 0 14rpx;
		border-radius: 10rpx;
		background: #ecfdf3;
		border: 1rpx solid #86efac;
		color: #16a34a;
		box-sizing: border-box;
	}
	.toolbar-ocr-ic {
		width: 30rpx;
		height: 30rpx;
		margin-right: 6rpx;
	}
	.toolbar-ocr-t {
		font-size: 22rpx;
		font-weight: 600;
		color: #16a34a;
		white-space: nowrap;
	}

	/* 手机端筛选按钮与 tab 同高，别把 tab 挤窄 */
	html:not(.is-win-shell) .advanced-filter-btn {
		flex: 0 0 auto;
		width: 116rpx;
		min-width: 116rpx;
		height: 60rpx;
		padding: 0;
		font-size: 24rpx;
		line-height: 60rpx;
		border-radius: 10rpx;
		white-space: nowrap;
		display: flex;
		align-items: center;
		justify-content: center;
	}

	.toolbar-hint {
		display: none;
		font-size: 22rpx;
		color: #9aa3ad;
	}

	/* uni-button 自带 margin:auto，会把按钮挤到中间 */
	.search-toolbar .advanced-filter-btn {
		margin: 0;
		flex: 0 0 auto;
	}
	
	.search-input-container {
		display: flex;
		align-items: center;
		background-color: #f8f8f8;
		border-radius: 50rpx;
		padding: 20rpx 30rpx;
		flex: 1;
		transition: all 0.3s ease;
		border: 2rpx solid transparent;
	}
	
	.search-input-container:focus-within,
	.search-input-container.focus {
		border-color: var(--ak-focus-border, #2f7ed8);
		background-color: #fff;
		box-shadow: var(--ak-focus-shadow, 0 0 0 4rpx rgba(64, 158, 255, 0.18), 0 10rpx 24rpx -6rpx rgba(31, 94, 168, 0.28), inset 0 0 0 2rpx rgba(64, 158, 255, 0.45), inset 0 2rpx 8rpx rgba(31, 94, 168, 0.10));
	}
	
	.search-icon {
		width: 36rpx;
		height: 36rpx;
		margin-right: 20rpx;
	}
	
	.search-input {
		flex: 1;
		font-size: 28rpx;
	}
	
	.filter-picker {
		background-color: #f8f8f8;
		border-radius: 50rpx;
		padding: 20rpx 30rpx;
		min-width: 200rpx;
	}
	
	.picker-text {
		font-size: 28rpx;
		color: #333;
		text-align: center;
	}
	
	/* 新增：高级筛选按钮样式 */
	.advanced-filter-btn {
		background-color: #409EFF;
		color: #fff;
		border-radius: 50rpx;
		padding: 20rpx 30rpx;
		font-size: 26rpx;
		white-space: nowrap;
	}
	
	/* 下拉面板按 iOS「浮层」处理：大圆角 + 细描边 + 双层柔和投影。
	   旧写法是「贴着输入框的延伸块」（下半圆角、无上边框），看着像被切开的公告条。 */
	.suggestions-dropdown {
		position: relative;
		background-color: rgba(255, 255, 255, 0.98);
		border-radius: 18rpx;
		box-shadow: 0 16rpx 48rpx rgba(16, 24, 40, 0.16), 0 2rpx 8rpx rgba(16, 24, 40, 0.06);
		z-index: 1000;
		overflow: hidden;
		border: 1rpx solid rgba(60, 60, 67, 0.10);
	}
	
	/* 424rpx 会切掉第 5 行的下半截，看着像渲染坏了；460rpx 刚好放下 5 个标准行 */
	.suggestions-list {
		max-height: 460rpx;
	}
	
	.suggestions-mask {
		position: fixed;
		top: 0;
		left: 0;
		right: 0;
		bottom: 0;
		background-color: transparent;
		z-index: 999;
	}
	
	/* 行高 88rpx ≈ iOS 标准 44pt 行；分隔线用「左侧内缩」的 inset 样式而不是满行线，
	   这是 iOS 列表最好认的细节 */
	.suggestion-item {
		position: relative;
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 16rpx;
		min-height: 88rpx;
		padding: 20rpx 26rpx;
		box-sizing: border-box;
		transition: background-color 0.12s ease;
	}
	
	.suggestion-item::after {
		content: '';
		position: absolute;
		left: 26rpx;
		right: 0;
		bottom: 0;
		height: 1rpx;
		background-color: rgba(60, 60, 67, 0.10);
		transform: scaleY(0.5);
	}
	
	.suggestion-item:last-child::after {
		display: none;
	}
	
	.suggestion-item:active {
		background-color: #f2f2f7;
	}
	
	.suggestion-content {
		display: flex;
		align-items: center;
		flex: 1;
		min-width: 0;
		gap: 14rpx;
	}
	
	.suggestion-name {
		font-size: 30rpx;
		color: #1c1c1e;
		font-weight: 600;
		letter-spacing: 0.2rpx;
		margin-right: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	
	.suggestion-tags {
		display: flex;
		gap: 8rpx;
		flex: none;
	}
	
	.suggestion-tag {
		font-size: 20rpx;
		line-height: 1.6;
		padding: 2rpx 10rpx;
		border-radius: 6rpx;
		color: #fff;
		font-weight: 500;
	}
	
	.suggestion-tag.english {
		background-color: #409EFF;
	}
	
	.suggestion-tag.japanese {
		background-color: #FF6B6B;
	}
	
	.suggestion-tag.nickname {
		background-color: #67C23A;
	}
	
	.suggestion-tag.type-normal {
		background-color: #67C23A;
	}
	
	.suggestion-tag.type-whitelist {
		background-color: #E6A23C;
	}
	
	.suggestion-tag.type-special {
		background-color: #F56C6C;
	}
	
	.suggestion-tag.type-cooperation {
		background-color: #909399;
	}
	
	.suggestion-tag.type-ambience {
		background-color: #409EFF;
	}
	
	/* 右侧「干员数据 / 盒号数据」：iOS 的 secondaryLabel，永远比正文弱一档 */
	.suggestion-type {
		flex: none;
		font-size: 22rpx;
		color: #8e8e93;
	}
	
	.load-more {
		display: flex;
		justify-content: center;
		align-items: center;
		padding: 22rpx 26rpx;
	}
	
	.load-more:active {
		background-color: #f2f2f7;
	}
	
	.load-more-text {
		font-size: 26rpx;
		color: #0a84ff;
		font-weight: 500;
	}

	/* 底部「搜索『关键词』」：下拉打开时查询键被收起，这里就是它的替身 */
	.suggestions-footer {
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 22rpx 26rpx;
		background-color: #f7f7fa;
		border-top: 1rpx solid rgba(60, 60, 67, 0.08);
	}
	
	.suggestions-footer:active {
		background-color: #ececf2;
	}
	
	.suggestions-footer-text {
		max-width: 100%;
		font-size: 26rpx;
		color: #0a84ff;
		font-weight: 500;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	
	.search-options {
		display: flex;
		justify-content: space-between;
		margin-bottom: 30rpx;
		gap: 15rpx;
	}
	
	.option-btn {
		flex: 1;
		background-color: #f0f0f0;
		color: #666;
		font-size: 26rpx;
		border-radius: 10rpx;
		padding: 20rpx 0;
		font-weight: 500;
		transition: all 0.3s ease;
	}
	
	.option-btn.active {
		background-color: #409EFF;
		color: #fff;
	}
	
	.option-btn:active {
		transform: scale(0.98);
	}
	
	.search-tips {
		margin-bottom: 25rpx;
		padding: 15rpx 0;
	}
	
	.search-tip-text {
		font-size: 26rpx;
		color: #666;
	}
	
	.search-tag {
		display: inline-block;
		background-color: #e8f4ff;
		color: #409EFF;
		padding: 6rpx 12rpx;
		border-radius: 6rpx;
		margin: 0 8rpx;
		font-size: 24rpx;
		font-weight: 500;
	}
	
	.search-btn {
		background-color: #409EFF;
		color: #fff;
		border-radius: 50rpx;
		font-size: 30rpx;
		padding: 24rpx 0;
		font-weight: 500;
		transition: all 0.3s ease;
	}
	
	.search-btn:active {
		background-color: #337ecc;
		transform: scale(0.98);
	}
	
	/* 数据状态区域 - 整合所有信息 */
	.data-status {
		background-color: #e8f4ff;
		border-radius: 16rpx;
		padding: 25rpx;
		margin-bottom: 30rpx;
		font-size: 24rpx;
		color: #409EFF;
	}
	
	.data-status-main {
		display: flex;
		justify-content: space-between;
		align-items: center;
		margin-bottom: 15rpx;
	}
	
	.status-text {
		font-size: 26rpx;
		font-weight: bold;
	}
	
	.data-status-actions {
		display: flex;
		align-items: center;
		gap: 15rpx;
	}
	
	.update-btn.small {
		background-color: #409EFF;
		color: #fff;
		border-radius: 50rpx;
		font-size: 22rpx;
		padding: 8rpx 20rpx;
		line-height: 1.4;
	}
	
	.data-details {
		display: flex;
		flex-direction: column;
		gap: 8rpx;
		border-top: 1rpx solid rgba(64, 158, 255, 0.2);
		padding-top: 15rpx;
	}
	
	.data-detail-item {
		font-size: 22rpx;
		color: #666;
	}
	
	.update-section {
		text-align: center;
		margin-top: 40rpx;
	}
	
	.update-btn {
		background-color: #67C23A;
		color: #fff;
		border-radius: 50rpx;
		font-size: 26rpx;
		padding: 20rpx 40rpx;
		margin-bottom: 20rpx;
	}
	
	.result-section {
		background-color: #fff;
		border-radius: 16rpx;
		padding: 30rpx;
		box-shadow: 0 4rpx 20rpx rgba(0, 0, 0, 0.05);
		margin-bottom: 30rpx;
	}
	
	.result-header {
		display: flex;
		justify-content: space-between;
		align-items: center;
		margin-bottom: 20rpx;
		padding-bottom: 20rpx;
		border-bottom: 1rpx solid #f0f0f0;
	}
	
	.result-title {
		font-size: 30rpx;
		font-weight: bold;
		color: #333;
	}
	
	.result-count {
		font-size: 24rpx;
		color: #999;
	}
	
	.advanced-filter-tip {
		font-size: 22rpx;
		color: #E6A23C;
		margin-left: 20rpx;
	}
	
	.result-list {
		/* max-height: 600rpx; 允许结果完全展示 */
	}
	
	.result-item {
		padding: 20rpx 0;
		border-bottom: 1rpx solid #f5f5f5;
	}
	
	.result-item:last-child {
		border-bottom: none;
	}
	
	/* 干员查询结果头部布局 */
	.character-result-header {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		gap: 20rpx;
	}
	
	.character-with-avatar {
		display: flex;
		align-items: flex-start;
		flex: 1;
	}
	
	.character-actions {
		display: flex;
		flex-direction: column;
		gap: 10rpx;
		align-items: flex-end;
	}
	
	.character-avatar-container {
		position: relative;
		margin-right: 20rpx;
		flex-shrink: 0;
	}
	
	.character-avatar {
		width: 80rpx;
		height: 80rpx;
		border-radius: 10rpx;
		border: 1rpx solid #e0e0e0;
	}
	
	.hot-character-icon {
		position: absolute;
		top: -8rpx;
		right: -8rpx;
		width: 30rpx;
		height: 30rpx;
		z-index: 2;
	}
	
	.favorite-indicator {
		position: absolute;
		bottom: -5rpx;
		right: -5rpx;
		width: 28rpx;
		height: 28rpx;
		background-color: #f0f0f0;
		color: #666;
		border-radius: 50%;
		display: flex;
		align-items: center;
		justify-content: center;
		font-size: 18rpx;
		border: 2rpx solid #fff;
		z-index: 3;
		transition: all 0.3s;
	}
	
	.favorite-indicator.favorited {
		background-color: #E6A23C;
		color: #fff;
	}
	
	.character-info {
		flex: 1;
	}
	
	.character-name-line {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		margin-bottom: 5rpx;
	}
	
	.label {
		font-size: 28rpx;
		color: #666;
		margin-right: 10rpx;
	}
	
	.value {
		font-size: 28rpx;
		color: #409EFF;
		font-weight: bold;
		margin-right: 20rpx;
	}
	
	.elite-tag {
		background-color: #FF6B6B;
		color: #fff;
		font-size: 20rpx;
		padding: 4rpx 8rpx;
		border-radius: 4rpx;
		font-weight: bold;
		margin-left: 10rpx;
	}
	
	.match-type {
		font-size: 22rpx;
		color: #999;
		margin-left: 10rpx;
	}
	
	.favorite-btn {
		background-color: #f0f0f0;
		color: #666;
		font-size: 24rpx;
		padding: 12rpx 20rpx;
		border-radius: 8rpx;
		transition: all 0.3s;
		white-space: nowrap;
	}
	
	.favorite-btn.favorited {
		background-color: #E6A23C;
		color: #fff;
	}
	
	.view-info-btn {
		background-color: #67C23A;
		color: #fff;
		font-size: 24rpx;
		padding: 12rpx 20rpx;
		border-radius: 8rpx;
		white-space: nowrap;
		flex-shrink: 0;
		height: fit-content;
	}
	
	.view-info-btn:active {
		background-color: #5daf34;
	}
	
	.box-header {
		display: flex;
		justify-content: space-between;
		align-items: center;
		margin-bottom: 15rpx;
		flex-wrap: wrap;
		gap: 15rpx;
	}
	
	.box-header-left {
		display: flex;
		align-items: center;
		gap: 15rpx;
		flex: 1;
	}
	
	.box-id {
		font-size: 28rpx;
		color: #666;
		font-weight: bold;
	}
	
	.box-type {
		font-size: 22rpx;
		padding: 6rpx 12rpx;
		border-radius: 6rpx;
		color: #fff;
	}
	
	.type-normal {
		background-color: #67C23A;
	}
	
	.type-whitelist {
		background-color: #E6A23C;
	}
	
	.type-special {
		background-color: #F56C6C;
	}
	
	.type-cooperation {
		background-color: #909399;
	}
	
	.type-ambience {
		background-color: #409EFF;
	}
	
	.box-header-right {
		display: flex;
		align-items: center;
		gap: 10rpx;
	}
	
	/* 干员网格布局 */
	.characters-grid {
		display: grid;
		grid-template-columns: repeat(2, 1fr);
		gap: 20rpx;
	}
	
	.character-card {
		display: flex;
		align-items: center;
		background-color: #f8fafc;
		border-radius: 12rpx;
		padding: 20rpx;
		transition: all 0.3s;
		cursor: pointer;
	}
	
	.character-card:active {
		background-color: #e8f4ff;
		transform: scale(0.98);
	}
	
	.character-name {
		font-size: 32rpx;
		color: #333;
		margin-right: 10rpx;
		font-weight: bold;
	}
	
	/* 市场价标签样式 */
	.market-price-tags {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8rpx;
		margin-top: 8rpx;
	}	
	.mp-src-logo {
		/* 正方形徽标（仿千岛 App 图标）；源图自带圆角，这里不要再裁一次 */
		width: 32rpx;
		height: 32rpx;
		flex-shrink: 0;
		margin-right: 6rpx;
	}

	
	.price-tag {
		font-size: 20rpx;
		padding: 4rpx 8rpx;
		border-radius: 4rpx;
		color: #fff;
		font-weight: bold;
	}
	
	.elite1-tag {
		background-color: #E6A23C;
	}
	
	.elite2-tag {
		background-color: #409EFF;
	}
	
	.empty-state {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		padding: 100rpx 0;
	}
	
	.empty-icon {
		width: 120rpx;
		height: 120rpx;
		margin-bottom: 30rpx;
		opacity: 0.5;
	}
	
	.empty-text {
		font-size: 28rpx;
		color: #999;
		margin-bottom: 15rpx;
	}
	
	.empty-tip {
		font-size: 24rpx;
		color: #ccc;
		text-align: center;
	}
	
	/* ============= 新增：高级筛选模态框样式 ============= */
	.advanced-filter-modal {
		position: fixed;
		top: 0;
		left: 0;
		right: 0;
		bottom: 0;
		background-color: rgba(0, 0, 0, 0.6);
		display: flex;
		align-items: center;
		justify-content: center;
		z-index: 12000;
		padding: 40rpx;
	}
	
	.modal-content {
		background-color: #fff;
		border-radius: 16rpx;
		width: 100%;
		max-width: 650rpx;
		max-height: 80vh;
		display: flex;
		flex-direction: column;
		overflow: hidden;
	}
	
	.modal-header {
		display: flex;
		justify-content: space-between;
		align-items: center;
		padding: 30rpx;
		border-bottom: 1rpx solid #f0f0f0;
	}
	
	.modal-title {
		font-size: 32rpx;
		font-weight: bold;
		color: #333;
	}
	
	.modal-body {
		flex: 1;
		padding: 30rpx;
	}
	
	.filter-group {
		margin-bottom: 40rpx;
	}
	
	.filter-group-title {
		font-size: 28rpx;
		font-weight: bold;
		color: #409EFF;
		display: block;
		margin-bottom: 20rpx;
	}
	
	.date-pickers {
		display: flex;
		gap: 20rpx;
	}
	
	.date-picker {
		flex: 1;
		background-color: #f8f8f8;
		border-radius: 10rpx;
		padding: 20rpx;
		text-align: center;
	}
	
	.radio-group {
		display: flex;
		flex-direction: column;
		gap: 20rpx;
	}
	
	.radio-label {
		display: flex;
		align-items: center;
		gap: 15rpx;
		font-size: 28rpx;
		color: #333;
	}
	
	.radio {
		width: 36rpx;
		height: 36rpx;
		border-radius: 50%;
		border: 2rpx solid #ccc;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		font-size: 28rpx;
		color: transparent;
		transition: all 0.2s;
	}
	
	.radio.active {
		border-color: #409EFF;
		color: #409EFF;
	}
	
	.modal-footer {
		display: flex;
		padding: 20rpx 30rpx;
		border-top: 1rpx solid #f0f0f0;
		gap: 20rpx;
	}
	
	.reset-btn {
		flex: 1;
		background-color: #f0f0f0;
		color: #666;
		font-size: 28rpx;
		padding: 20rpx;
		border-radius: 8rpx;
	}
	
	.cancel-btn {
		flex: 1;
		background-color: #f0f0f0;
		color: #666;
		font-size: 28rpx;
		padding: 20rpx;
		border-radius: 8rpx;
	}
	
	.confirm-btn {
		flex: 1;
		background-color: #409EFF;
		color: #fff;
		font-size: 28rpx;
		padding: 20rpx;
		border-radius: 8rpx;
	}
	
	/* 原各种模态框样式保持不变 */
	.image-modal {
		position: fixed;
		top: 0;
		left: 0;
		right: 0;
		bottom: 0;
		background-color: rgba(0, 0, 0, 0.8);
		display: flex;
		align-items: center;
		justify-content: center;
		z-index: 11000;
		padding: 40rpx;
	}
	
	.image-modal-content {
		background-color: #fff;
		border-radius: 16rpx;
		width: 100%;
		max-width: 700rpx;
		max-height: 90vh;
		display: flex;
		flex-direction: column;
		overflow: hidden;
	}
	
	.image-modal-header {
		display: flex;
		justify-content: space-between;
		align-items: center;
		padding: 30rpx;
		border-bottom: 1rpx solid #f0f0f0;
	}
	
	.image-modal-title {
		font-size: 30rpx;
		font-weight: bold;
		color: #333;
		display: block;
		flex: 1;
	}
	
	.close-btn {
		width: 60rpx;
		height: 60rpx;
		border-radius: 50%;
		background-color: #f0f0f0;
		color: #666;
		font-size: 36rpx;
		display: flex;
		align-items: center;
		justify-content: center;
	}
	
	.close-btn:active {
		background-color: #e0e0e0;
	}
	
	.image-container {
		flex: 1;
		padding: 30rpx;
		max-height: 70vh;
	}
	
	.box-selection-list {
		display: flex;
		flex-direction: column;
		gap: 20rpx;
	}
	
	.box-selection-item {
		background-color: #f8fafc;
		border-radius: 12rpx;
		padding: 20rpx;
		border: 1rpx solid #e0e0e0;
	}
	
	.box-selection-item:active {
		background-color: #e8f4ff;
	}
	
	.box-selection-header {
		display: flex;
		justify-content: space-between;
		align-items: center;
		margin-bottom: 10rpx;
	}
	
	.box-selection-left {
		display: flex;
		align-items: center;
		gap: 15rpx;
		flex: 1;
	}
	
	.box-selection-id {
		font-size: 28rpx;
		font-weight: bold;
		color: #409EFF;
	}
	
	.box-selection-type {
		font-size: 22rpx;
		padding: 6rpx 12rpx;
		border-radius: 6rpx;
		color: #fff;
	}
	
	.favorite-btn-small {
		background-color: #f0f0f0;
		color: #666;
		font-size: 24rpx;
		width: 60rpx;
		height: 60rpx;
		border-radius: 50%;
		display: flex;
		align-items: center;
		justify-content: center;
		transition: all 0.3s;
	}
	
	.favorite-btn-small.favorited {
		background-color: #E6A23C;
		color: #fff;
	}
	
	.box-selection-characters {
		display: flex;
		flex-wrap: wrap;
		gap: 10rpx;
	}
	
	.box-selection-character {
		background-color: #e8f4ff;
		color: #409EFF;
		padding: 6rpx 12rpx;
		border-radius: 6rpx;
		font-size: 22rpx;
	}
	
	.image-modal-footer {
		padding: 20rpx 30rpx;
		border-top: 1rpx solid #f0f0f0;
		text-align: center;
		display: flex;
		flex-direction: column;
		gap: 15rpx;
	}
	
	.modal-footer-actions {
		display: flex;
		gap: 15rpx;
	}
	
	.select-all-btn {
		flex: 1;
		background-color: #409EFF;
		color: #fff;
		font-size: 26rpx;
		padding: 15rpx 30rpx;
		border-radius: 8rpx;
	}
	
	.favorite-box-btn {
		flex: 1;
		background-color: #f0f0f0;
		color: #666;
		font-size: 26rpx;
		padding: 15rpx 30rpx;
		border-radius: 8rpx;
		transition: all 0.3s;
	}
	
	.favorite-box-btn.favorited {
		background-color: #E6A23C;
		color: #fff;
	}
	
	.image-tip {
		font-size: 24rpx;
		color: #999;
	}
	
	.box-characters-list {
		display: flex;
		flex-direction: column;
		gap: 15rpx;
	}
	
	.box-character-item {
		display: flex;
		justify-content: space-between;
		align-items: center;
		background-color: #f8fafc;
		border-radius: 12rpx;
		padding: 20rpx;
		border: 1rpx solid #e0e0e0;
	}
	
	.box-character-info {
		display: flex;
		align-items: center;
		flex: 1;
	}
	
	.character-details {
		flex: 1;
		margin-left: 15rpx;
	}
	
	/* 响应式调整 */
	@media (min-width: 750rpx) {
		.characters-grid {
			grid-template-columns: repeat(3, 1fr);
		}
	}
	
	@media (min-width: 1000rpx) {
		.characters-grid {
			grid-template-columns: repeat(5, 1fr);
		}
	}
	
	/* 移动端响应式调整 */
	@media (max-width: 750rpx) {
		.container {
			padding: 25rpx;
		}
		
		.search-section {
			padding: 0;
			margin-bottom: 25rpx;
		}
		
		.search-row {
			margin-bottom: 25rpx;
			gap: 15rpx;
			flex-wrap: wrap;
		}
		
		.search-input-container {
			padding: 18rpx 25rpx;
			flex: 1 1 calc(100% - 120rpx);
		}
		
		.filter-picker {
			padding: 18rpx 25rpx;
			min-width: 180rpx;
		}
		
		.advanced-filter-btn {
			padding: 18rpx 25rpx;
			font-size: 24rpx;
		}
		
		.suggestion-item {
			padding: 20rpx 25rpx;
		}
		
		.image-modal {
			padding: 20rpx;
		}
		
		.image-modal-content {
			max-width: 100%;
		}
		
		.character-result-header {
			flex-direction: column;
			align-items: flex-start;
		}
		
		.character-with-avatar {
			width: 100%;
			margin-bottom: 15rpx;
		}
		
		.character-actions {
			flex-direction: row;
			width: 100%;
			justify-content: flex-end;
		}
		
		.view-info-btn {
			align-self: flex-end;
			width: 100%;
		}
		
		.box-header {
			flex-direction: column;
			align-items: flex-start;
		}
		
		.box-header-left {
			width: 100%;
			margin-bottom: 10rpx;
		}
		
		.box-header-right {
			flex-direction: column;
			width: 100%;
			gap: 8rpx;
		}
		
		.favorite-btn, .view-info-btn {
			width: 100%;
			font-size: 22rpx;
			padding: 10rpx;
		}
		
		.box-selection-header {
			flex-direction: column;
			align-items: flex-start;
		}
		
		.box-selection-left {
			width: 100%;
			margin-bottom: 10rpx;
		}
		
		.favorite-btn-small {
			align-self: flex-end;
		}
		
		.box-character-item {
			flex-direction: column;
			align-items: flex-start;
		}
		
		.box-character-info {
			width: 100%;
			margin-bottom: 15rpx;
		}
		
		.box-character-item .favorite-btn {
			width: 100%;
		}
		
		.modal-footer-actions {
			flex-direction: column;
			width: 100%;
		}
		
		.select-all-btn, .favorite-box-btn {
			width: 100%;
			font-size: 24rpx;
		}
		
		.date-pickers {
			flex-direction: column;
		}
	}

	/* ========== 查询页双栏 · 深色（全局，不限桌面） ========== */
	.container.theme-ark .search-pane,
	.container.theme-liquidDark .search-pane {
		background-color: #1c2026;
		border: 1rpx solid rgba(255, 255, 255, 0.08);
		box-shadow: none;
	}
	.container.theme-ark .pane-title,
	.container.theme-liquidDark .pane-title {
		color: #e6e8eb;
	}
	.container.theme-ark .pane-sub,
	.container.theme-liquidDark .pane-sub,
	.container.theme-ark .pane-state-text,
	.container.theme-liquidDark .pane-state-text,
	.container.theme-ark .toolbar-hint,
	.container.theme-liquidDark .toolbar-hint {
		color: #8b939d;
	}
	.container.theme-ark .pane-search .search-input-container,
	.container.theme-liquidDark .pane-search .search-input-container {
		background-color: #242931;
	}
	.container.theme-ark .pane-search .search-input,
	.container.theme-liquidDark .pane-search .search-input {
		color: #e6e8eb;
	}
	.container.theme-ark .pane-body .result-item,
	.container.theme-liquidDark .pane-body .result-item {
		border-bottom-color: rgba(255, 255, 255, 0.06);
	}

	/* ========== 界园风格 ========== */
	.container.theme-jieyuan {
		background-color: #FAF3E0;
	}
	.container.theme-jieyuan .search-pane,
	.container.theme-jieyuan .result-card,
	.container.theme-jieyuan .box-selection-modal,
	.container.theme-jieyuan .modal-content,
	.container.theme-jieyuan .advanced-filter-modal .modal-content {
		background: rgba(255, 255, 255, 0.9);
		border: 1rpx solid rgba(226, 88, 132, 0.15);
	}
	.container.theme-jieyuan .search-input-container {
		background: rgba(0,0,0,0.05);
		border-color: rgba(226, 88, 132, 0.2);
	}
	.container.theme-jieyuan .search-input-container.focus {
		border-color: var(--ak-focus-border, #c2385f);
		box-shadow: var(--ak-focus-shadow, 0 0 0 4rpx rgba(226, 88, 132, 0.18), 0 10rpx 24rpx -6rpx rgba(150, 40, 75, 0.28), inset 0 0 0 2rpx rgba(226, 88, 132, 0.45), inset 0 2rpx 8rpx rgba(150, 40, 75, 0.10));
	}
	.container.theme-jieyuan .search-input { color: #333; }
	.container.theme-jieyuan .filter-picker { background: rgba(0,0,0,0.05); }
	.container.theme-jieyuan .picker-text { color: #333; }
	.container.theme-jieyuan .advanced-filter-btn,
	.container.theme-jieyuan .search-btn,
	.container.theme-jieyuan .update-btn,
	.container.theme-jieyuan .load-more-text,
	.container.theme-jieyuan .select-all-btn {
		background: linear-gradient(90deg, #e25884, #399383);
		color: #fff;
		border: none;
	}
	.container.theme-jieyuan .suggestion-item { border-bottom-color: rgba(226, 88, 132, 0.1); }
	.container.theme-jieyuan .suggestion-name { color: #333; }
	.container.theme-jieyuan .suggestion-type { color: #888; }
	.container.theme-jieyuan .box-id { color: #399383; }
	.container.theme-jieyuan .character-tag { background: linear-gradient(90deg, #e25884, #399383); color: #fff; }
	.container.theme-jieyuan .favorite-btn { background: linear-gradient(90deg, #e25884, #399383); color: #fff; border: none; }
	.container.theme-jieyuan .favorite-btn.favorited { background: rgba(226, 88, 132, 0.15); color: #e25884; }
	.container.theme-jieyuan .data-status { background: rgba(255, 255, 255, 0.9); border-left-color: #399383; color: #399383; }
	.container.theme-jieyuan .status-text { color: #333; }
	.container.theme-jieyuan .pagination { background: rgba(255, 255, 255, 0.9); }
	.container.theme-jieyuan .page-btn { background: rgba(0,0,0,0.05); color: #333; border-color: rgba(226, 88, 132, 0.2); }
	.container.theme-jieyuan .page-btn:active { background: linear-gradient(90deg, #e25884, #399383); color: #fff; }
	.container.theme-jieyuan .close-btn { background: rgba(226, 88, 132, 0.1); color: #e25884; }
	.container.theme-jieyuan .close-btn:active { background: #e25884; color: #fff; }
	.container.theme-jieyuan .modal-header { border-bottom-color: rgba(226, 88, 132, 0.1); }
	.container.theme-jieyuan .modal-title { color: #e25884; }
	.container.theme-jieyuan .box-selection-header { border-bottom-color: rgba(226, 88, 132, 0.1); }
	.container.theme-jieyuan .box-selection-title { color: #399383; }
	.container.theme-jieyuan .box-card { background: rgba(0,0,0,0.03); border-color: rgba(226, 88, 132, 0.1); }
	.container.theme-jieyuan .box-card:active { border-color: #e25884; }
	.container.theme-jieyuan .box-name { color: #333; }
	.container.theme-jieyuan .box-date { color: #888; }
	.container.theme-jieyuan .market-price-hint { background: rgba(226, 88, 132, 0.08); border-color: rgba(226, 88, 132, 0.2); }
	.container.theme-jieyuan .hint-text { color: #e25884; }
	.container.theme-jieyuan .advanced-filter-section { background: rgba(255, 255, 255, 0.95); border-color: rgba(226, 88, 132, 0.15); }
	.container.theme-jieyuan .advanced-filter-title { background: linear-gradient(90deg, #e25884, #399383); -webkit-background-clip: text; -webkit-text-fill-color: transparent; }
	.container.theme-jieyuan .section-title { color: #333; }
	.container.theme-jieyuan .section-subtitle { color: #888; }

.toolbar-toggle {
	text-align: right;
	padding: 6rpx 20rpx;
	font-size: 24rpx;
	color: #888;
}

/* ========== 卡片样式（同步 list.vue）========== */

/* 结果项卡片 */
.result-item.box-card {
	background-color: #fff;
	border-radius: 20rpx;
	padding: 30rpx;
	box-shadow: 0 4rpx 20rpx rgba(0, 0, 0, 0.08);
	overflow: hidden;
	margin-bottom: 20rpx;
}

/* 卡片头部 */
.box-card-header {
	display: flex;
	justify-content: space-between;
	align-items: center;
	margin-bottom: 20rpx;
	padding-bottom: 15rpx;
	border-bottom: 2rpx solid #f0f0f0;
}

.box-card-title {
	font-size: 36rpx;
	font-weight: bold;
	color: #409EFF;
}

.box-card-type {
	font-size: 22rpx;
	padding: 6rpx 16rpx;
	border-radius: 20rpx;
	color: #fff;
	font-weight: 500;
}

/* 官方图片区域 */
.box-image-section {
	margin: 0 -30rpx 20rpx;
	background: linear-gradient(135deg, #f5f7fa 0%, #e4e7ed 100%);
	position: relative;
}

.box-image-wrapper {
	max-height: 300rpx;
	overflow: hidden;
	transition: max-height 0.3s ease;
}

.box-image-wrapper.expanded {
	max-height: none;
}

.box-official-image {
	width: 100%;
	display: block;
}

/* 图片预览提示 */
.image-preview-hint {
	position: absolute;
	bottom: 60rpx;
	left: 50%;
	transform: translateX(-50%);
	background: rgba(0, 0, 0, 0.5);
	padding: 8rpx 20rpx;
	border-radius: 20rpx;
	opacity: 0;
	transition: opacity 0.3s;
}

.box-image-wrapper:active .image-preview-hint,
.box-image-wrapper:hover .image-preview-hint {
	opacity: 1;
}

.preview-hint-text {
	font-size: 22rpx;
	color: #fff;
}

/* 展开/收起按钮 */
.image-expand-btn {
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 16rpx 0;
	background: linear-gradient(to bottom, rgba(255,255,255,0) 0%, rgba(255,255,255,0.9) 30%, #fff 100%);
	position: absolute;
	bottom: 0;
	left: 0;
	right: 0;
	cursor: pointer;
}

.box-image-wrapper.expanded + .image-expand-btn {
	position: relative;
	background: #f8fafc;
	border-top: 1rpx solid #e0e0e0;
}

.expand-icon {
	font-size: 24rpx;
	color: #409EFF;
	margin-right: 8rpx;
}

.expand-text {
	font-size: 26rpx;
	color: #409EFF;
	font-weight: 500;
}

/* 基本信息网格 */
.box-info-grid {
	display: grid;
	grid-template-columns: repeat(2, 1fr);
	gap: 20rpx;
	margin-bottom: 25rpx;
	padding: 20rpx;
	background-color: #f8fafc;
	border-radius: 12rpx;
}

.info-item {
	display: flex;
	flex-direction: column;
	gap: 8rpx;
}

.info-label {
	font-size: 24rpx;
	color: #999;
}

.info-value {
	font-size: 28rpx;
	color: #333;
	font-weight: 500;
}

/* 复刻信息 */
.replicate-section {
	flex-direction: column;
}
.replicate-list {
	display: flex;
	flex-direction: column;
	margin-top: 6rpx;
}
.replicate-line {
	font-size: 24rpx;
	color: #67C23A;
	line-height: 1.6;
}
.replicate-line-empty {
	font-size: 24rpx;
	color: #999;
	margin-top: 6rpx;
}

/* 紧凑型干员网格 */
.characters-grid-compact {
	display: grid;
	grid-template-columns: repeat(2, 1fr);
	gap: 16rpx;
	margin-bottom: 20rpx;
}

.character-item-compact {
	display: flex;
	align-items: center;
	background-color: #f8fafc;
	border-radius: 12rpx;
	padding: 12rpx;
	transition: all 0.2s;
}

.character-item-compact:active {
	background-color: #e8f4ff;
	transform: scale(0.98);
}

.character-avatar-wrap {
	position: relative;
	margin-right: 12rpx;
	flex-shrink: 0;
}

.character-avatar-compact {
	width: 60rpx;
	height: 60rpx;
	border-radius: 8rpx;
	border: 1rpx solid #e0e0e0;
}

.character-info-compact {
	flex: 1;
	min-width: 0;
}

.character-name-compact {
	font-size: 26rpx;
	color: #333;
	font-weight: 600;
	display: block;
	margin-bottom: 4rpx;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.elite-tag-compact {
	font-size: 20rpx;
	color: #E6A23C;
	background: rgba(230, 162, 60, 0.1);
	padding: 2rpx 8rpx;
	border-radius: 4rpx;
}

/* 收藏指示器 */
.favorite-indicator {
	position: absolute;
	bottom: -4rpx;
	right: -4rpx;
	width: 28rpx;
	height: 28rpx;
	background-color: #f0f0f0;
	color: #666;
	border-radius: 50%;
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 18rpx;
	border: 2rpx solid #fff;
	z-index: 3;
}

.favorite-indicator.favorited {
	background-color: #E6A23C;
	color: #fff;
}

/* 操作按钮 */
.box-card-actions,
.character-card-actions {
	display: flex;
	gap: 20rpx;
	padding-top: 20rpx;
	border-top: 1rpx solid #f0f0f0;
}

.action-btn {
	flex: 1;
	font-size: 26rpx;
	padding: 16rpx 0;
	border-radius: 10rpx;
	text-align: center;
	font-weight: 500;
	border: none;
	background: transparent;
}

.action-btn.favorite-btn {
	background-color: #f0f0f0;
	color: #666;
}

.action-btn.favorite-btn.favorited {
	background-color: #E6A23C;
	color: #fff;
}

.action-btn.feedback-btn {
	background-color: #67C23A;
	color: #fff;
}

/* 干员查询结果卡片 */
.character-card-header {
	display: flex;
	align-items: center;
	margin-bottom: 20rpx;
	padding-bottom: 15rpx;
	border-bottom: 2rpx solid #f0f0f0;
}

.character-avatar-large {
	width: 100rpx;
	height: 100rpx;
	border-radius: 12rpx;
	border: 2rpx solid #e0e0e0;
	margin-right: 20rpx;
}

.character-info-main {
	flex: 1;
}

.character-name-main {
	font-size: 36rpx;
	font-weight: bold;
	color: #333;
	display: block;
	margin-bottom: 8rpx;
}

/* 盒号标签列表 */
.box-tags-section {
	margin-bottom: 20rpx;
}

.section-label {
	font-size: 26rpx;
	color: #666;
	margin-bottom: 15rpx;
	display: block;
}

.box-tags-list {
	display: flex;
	flex-wrap: wrap;
	gap: 12rpx;
}

.box-tag {
	display: flex;
	align-items: center;
	background-color: #e8f4ff;
	padding: 12rpx 20rpx;
	border-radius: 8rpx;
	transition: all 0.2s;
}

.box-tag:active {
	background-color: #409EFF;
}

.box-tag-text {
	font-size: 28rpx;
	color: #409EFF;
	font-weight: 500;
}

.box-tag:active .box-tag-text {
	color: #fff;
}

.box-tag-arrow {
	font-size: 20rpx;
	color: #409EFF;
	margin-left: 8rpx;
}

.box-tag:active .box-tag-arrow {
	color: #fff;
}

/* 主题适配 - 简单主题 */
.container.theme-simple .result-item.box-card {
	background-color: #fff;
	border: 1rpx solid #e0e0e0;
	box-shadow: none;
}/* 主题适配 - 结缘主题 */
.container.theme-jieyuan .result-item.box-card {
	background: #fff;
	border: 1rpx solid rgba(226, 88, 132, 0.15);
}

.container.theme-jieyuan .box-card-title {
	color: #e25884;
}

.container.theme-jieyuan .box-tag {
	background-color: rgba(226, 88, 132, 0.1);
}

.container.theme-jieyuan .box-tag-text {
	color: #e25884;
}

.container.theme-jieyuan .box-tag:active {
	background-color: #e25884;
}

.container.theme-jieyuan .box-tag:active .box-tag-text,
.container.theme-jieyuan .box-tag:active .box-tag-arrow {
	color: #fff;
}

/* ========== 卡片样式（同步 list.vue）========== */

/* 结果项卡片 */
.result-item.box-card {
	background-color: #fff;
	border-radius: 20rpx;
	padding: 30rpx;
	box-shadow: 0 4rpx 20rpx rgba(0, 0, 0, 0.08);
	overflow: hidden;
	margin-bottom: 20rpx;
}

/* 卡片头部 */
.box-card-header {
	display: flex;
	justify-content: space-between;
	align-items: center;
	margin-bottom: 20rpx;
	padding-bottom: 15rpx;
	border-bottom: 2rpx solid #f0f0f0;
}

.box-card-title {
	font-size: 36rpx;
	font-weight: bold;
	color: #409EFF;
}

.box-card-type {
	font-size: 22rpx;
	padding: 6rpx 16rpx;
	border-radius: 20rpx;
	color: #fff;
	font-weight: 500;
}

/* 官方图片区域 */
.box-image-section {
	margin: 0 -30rpx 20rpx;
	background: linear-gradient(135deg, #f5f7fa 0%, #e4e7ed 100%);
	position: relative;
}

.box-image-wrapper {
	max-height: 300rpx;
	overflow: hidden;
	transition: max-height 0.3s ease;
}

.box-image-wrapper.expanded {
	max-height: none;
}

.box-official-image {
	width: 100%;
	display: block;
}

/* 图片预览提示 */
.image-preview-hint {
	position: absolute;
	bottom: 60rpx;
	left: 50%;
	transform: translateX(-50%);
	background: rgba(0, 0, 0, 0.5);
	padding: 8rpx 20rpx;
	border-radius: 20rpx;
	opacity: 0;
	transition: opacity 0.3s;
}

.box-image-wrapper:active .image-preview-hint,
.box-image-wrapper:hover .image-preview-hint {
	opacity: 1;
}

.preview-hint-text {
	font-size: 22rpx;
	color: #fff;
}

/* 展开/收起按钮 */
.image-expand-btn {
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 16rpx 0;
	background: linear-gradient(to bottom, rgba(255,255,255,0) 0%, rgba(255,255,255,0.9) 30%, #fff 100%);
	position: absolute;
	bottom: 0;
	left: 0;
	right: 0;
	cursor: pointer;
}

.box-image-wrapper.expanded + .image-expand-btn {
	position: relative;
	background: #f8fafc;
	border-top: 1rpx solid #e0e0e0;
}

.expand-icon {
	font-size: 24rpx;
	color: #409EFF;
	margin-right: 8rpx;
}

.expand-text {
	font-size: 26rpx;
	color: #409EFF;
	font-weight: 500;
}

/* 基本信息网格 */
.box-info-grid {
	display: grid;
	grid-template-columns: repeat(2, 1fr);
	gap: 20rpx;
	margin-bottom: 25rpx;
	padding: 20rpx;
	background-color: #f8fafc;
	border-radius: 12rpx;
}

.info-item {
	display: flex;
	flex-direction: column;
	gap: 8rpx;
}

.info-label {
	font-size: 24rpx;
	color: #999;
}

.info-value {
	font-size: 28rpx;
	color: #333;
	font-weight: 500;
}

/* 复刻信息 */
.replicate-section {
	flex-direction: column;
}
.replicate-list {
	display: flex;
	flex-direction: column;
	margin-top: 6rpx;
}
.replicate-line {
	font-size: 24rpx;
	color: #67C23A;
	line-height: 1.6;
}
.replicate-line-empty {
	font-size: 24rpx;
	color: #999;
	margin-top: 6rpx;
}

/* 紧凑型干员网格 */
.characters-grid-compact {
	display: grid;
	grid-template-columns: repeat(2, 1fr);
	gap: 16rpx;
	margin-bottom: 20rpx;
}

.character-item-compact {
	display: flex;
	align-items: center;
	background-color: #f8fafc;
	border-radius: 12rpx;
	padding: 12rpx;
	transition: all 0.2s;
}

.character-item-compact:active {
	background-color: #e8f4ff;
	transform: scale(0.98);
}

.character-avatar-wrap {
	position: relative;
	margin-right: 12rpx;
	flex-shrink: 0;
}

.character-avatar-compact {
	width: 60rpx;
	height: 60rpx;
	border-radius: 8rpx;
	border: 1rpx solid #e0e0e0;
}

.character-info-compact {
	flex: 1;
	min-width: 0;
}

.character-name-compact {
	font-size: 26rpx;
	color: #333;
	font-weight: 600;
	display: block;
	margin-bottom: 4rpx;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.elite-tag-compact {
	font-size: 20rpx;
	color: #E6A23C;
	background: rgba(230, 162, 60, 0.1);
	padding: 2rpx 8rpx;
	border-radius: 4rpx;
}

/* 收藏指示器 */
.favorite-indicator {
	position: absolute;
	bottom: -4rpx;
	right: -4rpx;
	width: 28rpx;
	height: 28rpx;
	background-color: #f0f0f0;
	color: #666;
	border-radius: 50%;
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 18rpx;
	border: 2rpx solid #fff;
	z-index: 3;
}

.favorite-indicator.favorited {
	background-color: #E6A23C;
	color: #fff;
}

/* 操作按钮 */
.box-card-actions,
.character-card-actions {
	display: flex;
	gap: 20rpx;
	padding-top: 20rpx;
	border-top: 1rpx solid #f0f0f0;
}

.action-btn {
	flex: 1;
	font-size: 26rpx;
	padding: 16rpx 0;
	border-radius: 10rpx;
	text-align: center;
	font-weight: 500;
	border: none;
	background: transparent;
}

.action-btn.favorite-btn {
	background-color: #f0f0f0;
	color: #666;
}

.action-btn.favorite-btn.favorited {
	background-color: #E6A23C;
	color: #fff;
}

.action-btn.feedback-btn {
	background-color: #67C23A;
	color: #fff;
}

/* 干员查询结果卡片 */
.character-card-header {
	display: flex;
	align-items: center;
	margin-bottom: 20rpx;
	padding-bottom: 15rpx;
	border-bottom: 2rpx solid #f0f0f0;
}

.character-avatar-large {
	width: 100rpx;
	height: 100rpx;
	border-radius: 12rpx;
	border: 2rpx solid #e0e0e0;
	margin-right: 20rpx;
}

.character-info-main {
	flex: 1;
}

.character-name-main {
	font-size: 36rpx;
	font-weight: bold;
	color: #333;
	display: block;
	margin-bottom: 8rpx;
}

/* 盒号标签列表 */
.box-tags-section {
	margin-bottom: 20rpx;
}

.section-label {
	font-size: 26rpx;
	color: #666;
	margin-bottom: 15rpx;
	display: block;
}

.box-tags-list {
	display: flex;
	flex-wrap: wrap;
	gap: 12rpx;
}

.box-tag {
	display: flex;
	align-items: center;
	background-color: #e8f4ff;
	padding: 12rpx 20rpx;
	border-radius: 8rpx;
	transition: all 0.2s;
}

.box-tag:active {
	background-color: #409EFF;
}

.box-tag-text {
	font-size: 28rpx;
	color: #409EFF;
	font-weight: 500;
}

.box-tag:active .box-tag-text {
	color: #fff;
}

.box-tag-arrow {
	font-size: 20rpx;
	color: #409EFF;
	margin-left: 8rpx;
}

.box-tag:active .box-tag-arrow {
	color: #fff;
}

/* 主题适配 - 简单主题 */
.container.theme-simple .result-item.box-card {
	background-color: #fff;
	border: 1rpx solid #e0e0e0;
	box-shadow: none;
}/* 主题适配 - 结缘主题 */
.container.theme-jieyuan .result-item.box-card {
	background: #fff;
	border: 1rpx solid rgba(226, 88, 132, 0.15);
}

.container.theme-jieyuan .box-card-title {
	color: #e25884;
}

.container.theme-jieyuan .box-tag {
	background-color: rgba(226, 88, 132, 0.1);
}

.container.theme-jieyuan .box-tag-text {
	color: #e25884;
}

.container.theme-jieyuan .box-tag:active {
	background-color: #e25884;
}

.container.theme-jieyuan .box-tag:active .box-tag-text,
.container.theme-jieyuan .box-tag:active .box-tag-arrow {
	color: #fff;
}

/* ========== 卡片样式（同步 list.vue）========== */

/* 结果项卡片 */
.result-item.box-card {
	background-color: #fff;
	border-radius: 20rpx;
	padding: 30rpx;
	box-shadow: 0 4rpx 20rpx rgba(0, 0, 0, 0.08);
	overflow: hidden;
	margin-bottom: 20rpx;
}

/* 卡片头部 */
.box-card-header {
	display: flex;
	justify-content: space-between;
	align-items: center;
	margin-bottom: 20rpx;
	padding-bottom: 15rpx;
	border-bottom: 2rpx solid #f0f0f0;
}

.box-card-title {
	font-size: 36rpx;
	font-weight: bold;
	color: #409EFF;
}

.box-card-type {
	font-size: 22rpx;
	padding: 6rpx 16rpx;
	border-radius: 20rpx;
	color: #fff;
	font-weight: 500;
}

/* 官方图片区域 */
.box-image-section {
	margin: 0 -30rpx 20rpx;
	background: linear-gradient(135deg, #f5f7fa 0%, #e4e7ed 100%);
	position: relative;
}

.box-image-wrapper {
	max-height: 300rpx;
	overflow: hidden;
	transition: max-height 0.3s ease;
}

.box-image-wrapper.expanded {
	max-height: none;
}

.box-official-image {
	width: 100%;
	display: block;
}

/* 图片预览提示 */
.image-preview-hint {
	position: absolute;
	bottom: 60rpx;
	left: 50%;
	transform: translateX(-50%);
	background: rgba(0, 0, 0, 0.5);
	padding: 8rpx 20rpx;
	border-radius: 20rpx;
	opacity: 0;
	transition: opacity 0.3s;
}

.box-image-wrapper:active .image-preview-hint,
.box-image-wrapper:hover .image-preview-hint {
	opacity: 1;
}

.preview-hint-text {
	font-size: 22rpx;
	color: #fff;
}

/* 展开/收起按钮 */
.image-expand-btn {
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 16rpx 0;
	background: linear-gradient(to bottom, rgba(255,255,255,0) 0%, rgba(255,255,255,0.9) 30%, #fff 100%);
	position: absolute;
	bottom: 0;
	left: 0;
	right: 0;
	cursor: pointer;
}

.box-image-wrapper.expanded + .image-expand-btn {
	position: relative;
	background: #f8fafc;
	border-top: 1rpx solid #e0e0e0;
}

.expand-icon {
	font-size: 24rpx;
	color: #409EFF;
	margin-right: 8rpx;
}

.expand-text {
	font-size: 26rpx;
	color: #409EFF;
	font-weight: 500;
}

/* 基本信息网格 */
.box-info-grid {
	display: grid;
	grid-template-columns: repeat(2, 1fr);
	gap: 20rpx;
	margin-bottom: 25rpx;
	padding: 20rpx;
	background-color: #f8fafc;
	border-radius: 12rpx;
}

.info-item {
	display: flex;
	flex-direction: column;
	gap: 8rpx;
}

.info-label {
	font-size: 24rpx;
	color: #999;
}

.info-value {
	font-size: 28rpx;
	color: #333;
	font-weight: 500;
}

/* 复刻信息 */
.replicate-section {
	flex-direction: column;
}
.replicate-list {
	display: flex;
	flex-direction: column;
	margin-top: 6rpx;
}
.replicate-line {
	font-size: 24rpx;
	color: #67C23A;
	line-height: 1.6;
}
.replicate-line-empty {
	font-size: 24rpx;
	color: #999;
	margin-top: 6rpx;
}

/* 紧凑型干员网格 */
.characters-grid-compact {
	display: grid;
	grid-template-columns: repeat(2, 1fr);
	gap: 16rpx;
	margin-bottom: 20rpx;
}

.character-item-compact {
	display: flex;
	align-items: center;
	background-color: #f8fafc;
	border-radius: 12rpx;
	padding: 12rpx;
	transition: all 0.2s;
}

.character-item-compact:active {
	background-color: #e8f4ff;
	transform: scale(0.98);
}

.character-avatar-wrap {
	position: relative;
	margin-right: 12rpx;
	flex-shrink: 0;
}

.character-avatar-compact {
	width: 60rpx;
	height: 60rpx;
	border-radius: 8rpx;
	border: 1rpx solid #e0e0e0;
}

.character-info-compact {
	flex: 1;
	min-width: 0;
}

.character-name-compact {
	font-size: 26rpx;
	color: #333;
	font-weight: 600;
	display: block;
	margin-bottom: 4rpx;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.elite-tag-compact {
	font-size: 20rpx;
	color: #E6A23C;
	background: rgba(230, 162, 60, 0.1);
	padding: 2rpx 8rpx;
	border-radius: 4rpx;
}

/* 收藏指示器 */
.favorite-indicator {
	position: absolute;
	bottom: -4rpx;
	right: -4rpx;
	width: 28rpx;
	height: 28rpx;
	background-color: #f0f0f0;
	color: #666;
	border-radius: 50%;
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 18rpx;
	border: 2rpx solid #fff;
	z-index: 3;
}

.favorite-indicator.favorited {
	background-color: #E6A23C;
	color: #fff;
}

/* 操作按钮 */
.box-card-actions,
.character-card-actions {
	display: flex;
	gap: 20rpx;
	padding-top: 20rpx;
	border-top: 1rpx solid #f0f0f0;
}

.action-btn {
	flex: 1;
	font-size: 26rpx;
	padding: 16rpx 0;
	border-radius: 10rpx;
	text-align: center;
	font-weight: 500;
	border: none;
	background: transparent;
}

.action-btn.favorite-btn {
	background-color: #f0f0f0;
	color: #666;
}

.action-btn.favorite-btn.favorited {
	background-color: #E6A23C;
	color: #fff;
}

.action-btn.feedback-btn {
	background-color: #67C23A;
	color: #fff;
}

/* 干员查询结果卡片 */
.character-card-header {
	display: flex;
	align-items: center;
	margin-bottom: 20rpx;
	padding-bottom: 15rpx;
	border-bottom: 2rpx solid #f0f0f0;
}

.character-avatar-large {
	width: 100rpx;
	height: 100rpx;
	border-radius: 12rpx;
	border: 2rpx solid #e0e0e0;
	margin-right: 20rpx;
}

.character-info-main {
	flex: 1;
}

.character-name-main {
	font-size: 36rpx;
	font-weight: bold;
	color: #333;
	display: block;
	margin-bottom: 8rpx;
}

/* 盒号标签列表 */
.box-tags-section {
	margin-bottom: 20rpx;
}

.section-label {
	font-size: 26rpx;
	color: #666;
	margin-bottom: 15rpx;
	display: block;
}

.box-tags-list {
	display: flex;
	flex-wrap: wrap;
	gap: 12rpx;
}

.box-tag {
	display: flex;
	align-items: center;
	background-color: #e8f4ff;
	padding: 12rpx 20rpx;
	border-radius: 8rpx;
	transition: all 0.2s;
}

.box-tag:active {
	background-color: #409EFF;
}

.box-tag-text {
	font-size: 28rpx;
	color: #409EFF;
	font-weight: 500;
}

.box-tag:active .box-tag-text {
	color: #fff;
}

.box-tag-arrow {
	font-size: 20rpx;
	color: #409EFF;
	margin-left: 8rpx;
}

.box-tag:active .box-tag-arrow {
	color: #fff;
}

/* 主题适配 - 简单主题 */
.container.theme-simple .result-item.box-card {
	background-color: #fff;
	border: 1rpx solid #e0e0e0;
	box-shadow: none;
}/* 主题适配 - 结缘主题 */
.container.theme-jieyuan .result-item.box-card {
	background: #fff;
	border: 1rpx solid rgba(226, 88, 132, 0.15);
}

.container.theme-jieyuan .box-card-title {
	color: #e25884;
}

.container.theme-jieyuan .box-tag {
	background-color: rgba(226, 88, 132, 0.1);
}

.container.theme-jieyuan .box-tag-text {
	color: #e25884;
}

.container.theme-jieyuan .box-tag:active {
	background-color: #e25884;
}

.container.theme-jieyuan .box-tag:active .box-tag-text,
.container.theme-jieyuan .box-tag:active .box-tag-arrow {
	color: #fff;
}

/* ========== 卡片样式（同步 list.vue）========== */

/* 结果项卡片 */
.result-item.box-card {
	background-color: #fff;
	border-radius: 20rpx;
	padding: 30rpx;
	box-shadow: 0 4rpx 20rpx rgba(0, 0, 0, 0.08);
	overflow: hidden;
	margin-bottom: 20rpx;
}

/* 卡片头部 */
.box-card-header {
	display: flex;
	justify-content: space-between;
	align-items: center;
	margin-bottom: 20rpx;
	padding-bottom: 15rpx;
	border-bottom: 2rpx solid #f0f0f0;
}

.box-card-title {
	font-size: 36rpx;
	font-weight: bold;
	color: #409EFF;
}

.box-card-type {
	font-size: 22rpx;
	padding: 6rpx 16rpx;
	border-radius: 20rpx;
	color: #fff;
	font-weight: 500;
}

/* 官方图片区域 */
.box-image-section {
	margin: 0 -30rpx 20rpx;
	background: linear-gradient(135deg, #f5f7fa 0%, #e4e7ed 100%);
	position: relative;
}

.box-image-wrapper {
	max-height: 300rpx;
	overflow: hidden;
	transition: max-height 0.3s ease;
}

.box-image-wrapper.expanded {
	max-height: none;
}

.box-official-image {
	width: 100%;
	display: block;
}

/* 图片预览提示 */
.image-preview-hint {
	position: absolute;
	bottom: 60rpx;
	left: 50%;
	transform: translateX(-50%);
	background: rgba(0, 0, 0, 0.5);
	padding: 8rpx 20rpx;
	border-radius: 20rpx;
	opacity: 0;
	transition: opacity 0.3s;
}

.box-image-wrapper:active .image-preview-hint,
.box-image-wrapper:hover .image-preview-hint {
	opacity: 1;
}

.preview-hint-text {
	font-size: 22rpx;
	color: #fff;
}

/* 展开/收起按钮 */
.image-expand-btn {
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 16rpx 0;
	background: linear-gradient(to bottom, rgba(255,255,255,0) 0%, rgba(255,255,255,0.9) 30%, #fff 100%);
	position: absolute;
	bottom: 0;
	left: 0;
	right: 0;
	cursor: pointer;
}

.box-image-wrapper.expanded + .image-expand-btn {
	position: relative;
	background: #f8fafc;
	border-top: 1rpx solid #e0e0e0;
}

.expand-icon {
	font-size: 24rpx;
	color: #409EFF;
	margin-right: 8rpx;
}

.expand-text {
	font-size: 26rpx;
	color: #409EFF;
	font-weight: 500;
}

/* 基本信息网格 */
.box-info-grid {
	display: grid;
	grid-template-columns: repeat(2, 1fr);
	gap: 20rpx;
	margin-bottom: 25rpx;
	padding: 20rpx;
	background-color: #f8fafc;
	border-radius: 12rpx;
}

.info-item {
	display: flex;
	flex-direction: column;
	gap: 8rpx;
}

.info-label {
	font-size: 24rpx;
	color: #999;
}

.info-value {
	font-size: 28rpx;
	color: #333;
	font-weight: 500;
}

/* 复刻信息 */
.replicate-section {
	flex-direction: column;
}
.replicate-list {
	display: flex;
	flex-direction: column;
	margin-top: 6rpx;
}
.replicate-line {
	font-size: 24rpx;
	color: #67C23A;
	line-height: 1.6;
}
.replicate-line-empty {
	font-size: 24rpx;
	color: #999;
	margin-top: 6rpx;
}

/* 紧凑型干员网格 */
.characters-grid-compact {
	display: grid;
	grid-template-columns: repeat(2, 1fr);
	gap: 16rpx;
	margin-bottom: 20rpx;
}

.character-item-compact {
	display: flex;
	align-items: center;
	background-color: #f8fafc;
	border-radius: 12rpx;
	padding: 12rpx;
	transition: all 0.2s;
}

.character-item-compact:active {
	background-color: #e8f4ff;
	transform: scale(0.98);
}

.character-avatar-wrap {
	position: relative;
	margin-right: 12rpx;
	flex-shrink: 0;
}

.character-avatar-compact {
	width: 60rpx;
	height: 60rpx;
	border-radius: 8rpx;
	border: 1rpx solid #e0e0e0;
}

.character-info-compact {
	flex: 1;
	min-width: 0;
}

.character-name-compact {
	font-size: 26rpx;
	color: #333;
	font-weight: 600;
	display: block;
	margin-bottom: 4rpx;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.elite-tag-compact {
	font-size: 20rpx;
	color: #E6A23C;
	background: rgba(230, 162, 60, 0.1);
	padding: 2rpx 8rpx;
	border-radius: 4rpx;
}

/* 收藏指示器 */
.favorite-indicator {
	position: absolute;
	bottom: -4rpx;
	right: -4rpx;
	width: 28rpx;
	height: 28rpx;
	background-color: #f0f0f0;
	color: #666;
	border-radius: 50%;
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 18rpx;
	border: 2rpx solid #fff;
	z-index: 3;
}

.favorite-indicator.favorited {
	background-color: #E6A23C;
	color: #fff;
}

/* 操作按钮 */
.box-card-actions,
.character-card-actions {
	display: flex;
	gap: 20rpx;
	padding-top: 20rpx;
	border-top: 1rpx solid #f0f0f0;
}

.action-btn {
	flex: 1;
	font-size: 26rpx;
	padding: 16rpx 0;
	border-radius: 10rpx;
	text-align: center;
	font-weight: 500;
	border: none;
	background: transparent;
}

.action-btn.favorite-btn {
	background-color: #f0f0f0;
	color: #666;
}

.action-btn.favorite-btn.favorited {
	background-color: #E6A23C;
	color: #fff;
}

.action-btn.feedback-btn {
	background-color: #67C23A;
	color: #fff;
}

/* 干员查询结果卡片 */
.character-card-header {
	display: flex;
	align-items: center;
	margin-bottom: 20rpx;
	padding-bottom: 15rpx;
	border-bottom: 2rpx solid #f0f0f0;
}

.character-avatar-large {
	width: 100rpx;
	height: 100rpx;
	border-radius: 12rpx;
	border: 2rpx solid #e0e0e0;
	margin-right: 20rpx;
}

.character-info-main {
	flex: 1;
}

.character-name-main {
	font-size: 36rpx;
	font-weight: bold;
	color: #333;
	display: block;
	margin-bottom: 8rpx;
}

/* 盒号标签列表 */
.box-tags-section {
	margin-bottom: 20rpx;
}

.section-label {
	font-size: 26rpx;
	color: #666;
	margin-bottom: 15rpx;
	display: block;
}

.box-tags-list {
	display: flex;
	flex-wrap: wrap;
	gap: 12rpx;
}

.box-tag {
	display: flex;
	align-items: center;
	background-color: #e8f4ff;
	padding: 12rpx 20rpx;
	border-radius: 8rpx;
	transition: all 0.2s;
}

.box-tag:active {
	background-color: #409EFF;
}

.box-tag-text {
	font-size: 28rpx;
	color: #409EFF;
	font-weight: 500;
}

.box-tag:active .box-tag-text {
	color: #fff;
}

.box-tag-arrow {
	font-size: 20rpx;
	color: #409EFF;
	margin-left: 8rpx;
}

.box-tag:active .box-tag-arrow {
	color: #fff;
}

/* 主题适配 - 简单主题 */
.container.theme-simple .result-item.box-card {
	background-color: #fff;
	border: 1rpx solid #e0e0e0;
	box-shadow: none;
}/* 主题适配 - 结缘主题 */
.container.theme-jieyuan .result-item.box-card {
	background: #fff;
	border: 1rpx solid rgba(226, 88, 132, 0.15);
}

.container.theme-jieyuan .box-card-title {
	color: #e25884;
}

.container.theme-jieyuan .box-tag {
	background-color: rgba(226, 88, 132, 0.1);
}

.container.theme-jieyuan .box-tag-text {
	color: #e25884;
}

.container.theme-jieyuan .box-tag:active {
	background-color: #e25884;
}

.container.theme-jieyuan .box-tag:active .box-tag-text,
.container.theme-jieyuan .box-tag:active .box-tag-arrow {
	color: #fff;
}

/* ========== 卡片样式（同步 list.vue）========== */

/* 结果项卡片 */
.result-item.box-card {
	background-color: #fff;
	border-radius: 20rpx;
	padding: 30rpx;
	box-shadow: 0 4rpx 20rpx rgba(0, 0, 0, 0.08);
	overflow: hidden;
	margin-bottom: 20rpx;
}

/* 卡片头部 */
.box-card-header {
	display: flex;
	justify-content: space-between;
	align-items: center;
	margin-bottom: 20rpx;
	padding-bottom: 15rpx;
	border-bottom: 2rpx solid #f0f0f0;
}

.box-card-title {
	font-size: 36rpx;
	font-weight: bold;
	color: #409EFF;
}

.box-card-type {
	font-size: 22rpx;
	padding: 6rpx 16rpx;
	border-radius: 20rpx;
	color: #fff;
	font-weight: 500;
}

/* 官方图片区域 */
.box-image-section {
	margin: 0 -30rpx 20rpx;
	background: linear-gradient(135deg, #f5f7fa 0%, #e4e7ed 100%);
	position: relative;
}

.box-image-wrapper {
	max-height: 300rpx;
	overflow: hidden;
	transition: max-height 0.3s ease;
}

.box-image-wrapper.expanded {
	max-height: none;
}

.box-official-image {
	width: 100%;
	display: block;
}

/* 图片预览提示 */
.image-preview-hint {
	position: absolute;
	bottom: 60rpx;
	left: 50%;
	transform: translateX(-50%);
	background: rgba(0, 0, 0, 0.5);
	padding: 8rpx 20rpx;
	border-radius: 20rpx;
	opacity: 0;
	transition: opacity 0.3s;
}

.box-image-wrapper:active .image-preview-hint,
.box-image-wrapper:hover .image-preview-hint {
	opacity: 1;
}

.preview-hint-text {
	font-size: 22rpx;
	color: #fff;
}

/* 展开/收起按钮 */
.image-expand-btn {
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 16rpx 0;
	background: linear-gradient(to bottom, rgba(255,255,255,0) 0%, rgba(255,255,255,0.9) 30%, #fff 100%);
	position: absolute;
	bottom: 0;
	left: 0;
	right: 0;
	cursor: pointer;
}

.box-image-wrapper.expanded + .image-expand-btn {
	position: relative;
	background: #f8fafc;
	border-top: 1rpx solid #e0e0e0;
}

.expand-icon {
	font-size: 24rpx;
	color: #409EFF;
	margin-right: 8rpx;
}

.expand-text {
	font-size: 26rpx;
	color: #409EFF;
	font-weight: 500;
}

/* 基本信息网格 */
.box-info-grid {
	display: grid;
	grid-template-columns: repeat(2, 1fr);
	gap: 20rpx;
	margin-bottom: 25rpx;
	padding: 20rpx;
	background-color: #f8fafc;
	border-radius: 12rpx;
}

.info-item {
	display: flex;
	flex-direction: column;
	gap: 8rpx;
}

.info-label {
	font-size: 24rpx;
	color: #999;
}

.info-value {
	font-size: 28rpx;
	color: #333;
	font-weight: 500;
}

/* 复刻信息 */
.replicate-section {
	flex-direction: column;
}
.replicate-list {
	display: flex;
	flex-direction: column;
	margin-top: 6rpx;
}
.replicate-line {
	font-size: 24rpx;
	color: #67C23A;
	line-height: 1.6;
}
.replicate-line-empty {
	font-size: 24rpx;
	color: #999;
	margin-top: 6rpx;
}

/* 紧凑型干员网格 */
.characters-grid-compact {
	display: grid;
	grid-template-columns: repeat(2, 1fr);
	gap: 16rpx;
	margin-bottom: 20rpx;
}

.character-item-compact {
	display: flex;
	align-items: center;
	background-color: #f8fafc;
	border-radius: 12rpx;
	padding: 12rpx;
	transition: all 0.2s;
}

.character-item-compact:active {
	background-color: #e8f4ff;
	transform: scale(0.98);
}

.character-avatar-wrap {
	position: relative;
	margin-right: 12rpx;
	flex-shrink: 0;
}

.character-avatar-compact {
	width: 60rpx;
	height: 60rpx;
	border-radius: 8rpx;
	border: 1rpx solid #e0e0e0;
}

.character-info-compact {
	flex: 1;
	min-width: 0;
}

.character-name-compact {
	font-size: 26rpx;
	color: #333;
	font-weight: 600;
	display: block;
	margin-bottom: 4rpx;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.elite-tag-compact {
	font-size: 20rpx;
	color: #E6A23C;
	background: rgba(230, 162, 60, 0.1);
	padding: 2rpx 8rpx;
	border-radius: 4rpx;
}

/* 收藏指示器 */
.favorite-indicator {
	position: absolute;
	bottom: -4rpx;
	right: -4rpx;
	width: 28rpx;
	height: 28rpx;
	background-color: #f0f0f0;
	color: #666;
	border-radius: 50%;
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 18rpx;
	border: 2rpx solid #fff;
	z-index: 3;
}

.favorite-indicator.favorited {
	background-color: #E6A23C;
	color: #fff;
}

/* 操作按钮 */
.box-card-actions,
.character-card-actions {
	display: flex;
	gap: 20rpx;
	padding-top: 20rpx;
	border-top: 1rpx solid #f0f0f0;
}

.action-btn {
	flex: 1;
	font-size: 26rpx;
	padding: 16rpx 0;
	border-radius: 10rpx;
	text-align: center;
	font-weight: 500;
	border: none;
	background: transparent;
}

.action-btn.favorite-btn {
	background-color: #f0f0f0;
	color: #666;
}

.action-btn.favorite-btn.favorited {
	background-color: #E6A23C;
	color: #fff;
}

.action-btn.feedback-btn {
	background-color: #67C23A;
	color: #fff;
}

/* 干员查询结果卡片 */
.character-card-header {
	display: flex;
	align-items: center;
	margin-bottom: 20rpx;
	padding-bottom: 15rpx;
	border-bottom: 2rpx solid #f0f0f0;
}

.character-avatar-large {
	width: 100rpx;
	height: 100rpx;
	border-radius: 12rpx;
	border: 2rpx solid #e0e0e0;
	margin-right: 20rpx;
}

.character-info-main {
	flex: 1;
}

.character-name-main {
	font-size: 36rpx;
	font-weight: bold;
	color: #333;
	display: block;
	margin-bottom: 8rpx;
}

/* 盒号标签列表 */
.box-tags-section {
	margin-bottom: 20rpx;
}

.section-label {
	font-size: 26rpx;
	color: #666;
	margin-bottom: 15rpx;
	display: block;
}

.box-tags-list {
	display: flex;
	flex-wrap: wrap;
	gap: 12rpx;
}

.box-tag {
	display: flex;
	align-items: center;
	background-color: #e8f4ff;
	padding: 12rpx 20rpx;
	border-radius: 8rpx;
	transition: all 0.2s;
}

.box-tag:active {
	background-color: #409EFF;
}

.box-tag-text {
	font-size: 28rpx;
	color: #409EFF;
	font-weight: 500;
}

.box-tag:active .box-tag-text {
	color: #fff;
}

.box-tag-arrow {
	font-size: 20rpx;
	color: #409EFF;
	margin-left: 8rpx;
}

.box-tag:active .box-tag-arrow {
	color: #fff;
}

/* 主题适配 - 简单主题 */
.container.theme-simple .result-item.box-card {
	background-color: #fff;
	border: 1rpx solid #e0e0e0;
	box-shadow: none;
}/* 主题适配 - 结缘主题 */
.container.theme-jieyuan .result-item.box-card {
	background: #fff;
	border: 1rpx solid rgba(226, 88, 132, 0.15);
}

.container.theme-jieyuan .box-card-title {
	color: #e25884;
}

.container.theme-jieyuan .box-tag {
	background-color: rgba(226, 88, 132, 0.1);
}

.container.theme-jieyuan .box-tag-text {
	color: #e25884;
}

.container.theme-jieyuan .box-tag:active {
	background-color: #e25884;
}

.container.theme-jieyuan .box-tag:active .box-tag-text,
.container.theme-jieyuan .box-tag:active .box-tag-arrow {
	color: #fff;
}

/* ========== 卡片样式（同步 list.vue）========== */

/* 结果项卡片 */
.result-item.box-card {
	background-color: #fff;
	border-radius: 20rpx;
	padding: 30rpx;
	box-shadow: 0 4rpx 20rpx rgba(0, 0, 0, 0.08);
	overflow: hidden;
	margin-bottom: 20rpx;
}

/* 卡片头部 */
.box-card-header {
	display: flex;
	justify-content: space-between;
	align-items: center;
	margin-bottom: 20rpx;
	padding-bottom: 15rpx;
	border-bottom: 2rpx solid #f0f0f0;
}

.box-card-title {
	font-size: 36rpx;
	font-weight: bold;
	color: #409EFF;
}

.box-card-type {
	font-size: 22rpx;
	padding: 6rpx 16rpx;
	border-radius: 20rpx;
	color: #fff;
	font-weight: 500;
}

/* 官方图片区域 */
.box-image-section {
	margin: 0 -30rpx 20rpx;
	background: linear-gradient(135deg, #f5f7fa 0%, #e4e7ed 100%);
	position: relative;
}

.box-image-wrapper {
	max-height: 300rpx;
	overflow: hidden;
	transition: max-height 0.3s ease;
}

.box-image-wrapper.expanded {
	max-height: none;
}

.box-official-image {
	width: 100%;
	display: block;
}

/* 图片预览提示 */
.image-preview-hint {
	position: absolute;
	bottom: 60rpx;
	left: 50%;
	transform: translateX(-50%);
	background: rgba(0, 0, 0, 0.5);
	padding: 8rpx 20rpx;
	border-radius: 20rpx;
	opacity: 0;
	transition: opacity 0.3s;
}

.box-image-wrapper:active .image-preview-hint,
.box-image-wrapper:hover .image-preview-hint {
	opacity: 1;
}

.preview-hint-text {
	font-size: 22rpx;
	color: #fff;
}

/* 展开/收起按钮 */
.image-expand-btn {
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 16rpx 0;
	background: linear-gradient(to bottom, rgba(255,255,255,0) 0%, rgba(255,255,255,0.9) 30%, #fff 100%);
	position: absolute;
	bottom: 0;
	left: 0;
	right: 0;
	cursor: pointer;
}

.box-image-wrapper.expanded + .image-expand-btn {
	position: relative;
	background: #f8fafc;
	border-top: 1rpx solid #e0e0e0;
}

.expand-icon {
	font-size: 24rpx;
	color: #409EFF;
	margin-right: 8rpx;
}

.expand-text {
	font-size: 26rpx;
	color: #409EFF;
	font-weight: 500;
}

/* 基本信息网格 */
.box-info-grid {
	display: grid;
	grid-template-columns: repeat(2, 1fr);
	gap: 20rpx;
	margin-bottom: 25rpx;
	padding: 20rpx;
	background-color: #f8fafc;
	border-radius: 12rpx;
}

.info-item {
	display: flex;
	flex-direction: column;
	gap: 8rpx;
}

.info-label {
	font-size: 24rpx;
	color: #999;
}

.info-value {
	font-size: 28rpx;
	color: #333;
	font-weight: 500;
}

/* 复刻信息 */
.replicate-section {
	flex-direction: column;
}
.replicate-list {
	display: flex;
	flex-direction: column;
	margin-top: 6rpx;
}
.replicate-line {
	font-size: 24rpx;
	color: #67C23A;
	line-height: 1.6;
}
.replicate-line-empty {
	font-size: 24rpx;
	color: #999;
	margin-top: 6rpx;
}

/* 紧凑型干员网格 */
.characters-grid-compact {
	display: grid;
	grid-template-columns: repeat(2, 1fr);
	gap: 16rpx;
	margin-bottom: 20rpx;
}

.character-item-compact {
	display: flex;
	align-items: center;
	background-color: #f8fafc;
	border-radius: 12rpx;
	padding: 12rpx;
	transition: all 0.2s;
}

.character-item-compact:active {
	background-color: #e8f4ff;
	transform: scale(0.98);
}

.character-avatar-wrap {
	position: relative;
	margin-right: 12rpx;
	flex-shrink: 0;
}

.character-avatar-compact {
	width: 60rpx;
	height: 60rpx;
	border-radius: 8rpx;
	border: 1rpx solid #e0e0e0;
}

.character-info-compact {
	flex: 1;
	min-width: 0;
}

.character-name-compact {
	font-size: 26rpx;
	color: #333;
	font-weight: 600;
	display: block;
	margin-bottom: 4rpx;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.elite-tag-compact {
	font-size: 20rpx;
	color: #E6A23C;
	background: rgba(230, 162, 60, 0.1);
	padding: 2rpx 8rpx;
	border-radius: 4rpx;
}

/* 收藏指示器 */
.favorite-indicator {
	position: absolute;
	bottom: -4rpx;
	right: -4rpx;
	width: 28rpx;
	height: 28rpx;
	background-color: #f0f0f0;
	color: #666;
	border-radius: 50%;
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 18rpx;
	border: 2rpx solid #fff;
	z-index: 3;
}

.favorite-indicator.favorited {
	background-color: #E6A23C;
	color: #fff;
}

/* 操作按钮 */
.box-card-actions,
.character-card-actions {
	display: flex;
	gap: 20rpx;
	padding-top: 20rpx;
	border-top: 1rpx solid #f0f0f0;
}

.action-btn {
	flex: 1;
	font-size: 26rpx;
	padding: 16rpx 0;
	border-radius: 10rpx;
	text-align: center;
	font-weight: 500;
	border: none;
	background: transparent;
}

.action-btn.favorite-btn {
	background-color: #f0f0f0;
	color: #666;
}

.action-btn.favorite-btn.favorited {
	background-color: #E6A23C;
	color: #fff;
}

.action-btn.feedback-btn {
	background-color: #67C23A;
	color: #fff;
}

/* 干员查询结果卡片 */
.character-card-header {
	display: flex;
	align-items: center;
	margin-bottom: 20rpx;
	padding-bottom: 15rpx;
	border-bottom: 2rpx solid #f0f0f0;
}

.character-avatar-large {
	width: 100rpx;
	height: 100rpx;
	border-radius: 12rpx;
	border: 2rpx solid #e0e0e0;
	margin-right: 20rpx;
}

.character-info-main {
	flex: 1;
}

.character-name-main {
	font-size: 36rpx;
	font-weight: bold;
	color: #333;
	display: block;
	margin-bottom: 8rpx;
}

/* 盒号标签列表 */
.box-tags-section {
	margin-bottom: 20rpx;
}

.section-label {
	font-size: 26rpx;
	color: #666;
	margin-bottom: 15rpx;
	display: block;
}

.box-tags-list {
	display: flex;
	flex-wrap: wrap;
	gap: 12rpx;
}

.box-tag {
	display: flex;
	align-items: center;
	background-color: #e8f4ff;
	padding: 12rpx 20rpx;
	border-radius: 8rpx;
	transition: all 0.2s;
}

.box-tag:active {
	background-color: #409EFF;
}

.box-tag-text {
	font-size: 28rpx;
	color: #409EFF;
	font-weight: 500;
}

.box-tag:active .box-tag-text {
	color: #fff;
}

.box-tag-arrow {
	font-size: 20rpx;
	color: #409EFF;
	margin-left: 8rpx;
}

.box-tag:active .box-tag-arrow {
	color: #fff;
}

/* 主题适配 - 简单主题 */
.container.theme-simple .result-item.box-card {
	background-color: #fff;
	border: 1rpx solid #e0e0e0;
	box-shadow: none;
}/* 主题适配 - 结缘主题 */
.container.theme-jieyuan .result-item.box-card {
	background: #fff;
	border: 1rpx solid rgba(226, 88, 132, 0.15);
}

.container.theme-jieyuan .box-card-title {
	color: #e25884;
}

.container.theme-jieyuan .box-tag {
	background-color: rgba(226, 88, 132, 0.1);
}

.container.theme-jieyuan .box-tag-text {
	color: #e25884;
}

.container.theme-jieyuan .box-tag:active {
	background-color: #e25884;
}

.container.theme-jieyuan .box-tag:active .box-tag-text,
.container.theme-jieyuan .box-tag:active .box-tag-arrow {
	color: #fff;
}

/* ========== 卡片样式（同步 list.vue）========== */

/* 结果项卡片 */
.result-item.box-card {
	background-color: #fff;
	border-radius: 20rpx;
	padding: 30rpx;
	box-shadow: 0 4rpx 20rpx rgba(0, 0, 0, 0.08);
	overflow: hidden;
	margin-bottom: 20rpx;
}

/* 卡片头部 */
.box-card-header {
	display: flex;
	justify-content: space-between;
	align-items: center;
	margin-bottom: 20rpx;
	padding-bottom: 15rpx;
	border-bottom: 2rpx solid #f0f0f0;
}

.box-card-title {
	font-size: 36rpx;
	font-weight: bold;
	color: #409EFF;
}

.box-card-type {
	font-size: 22rpx;
	padding: 6rpx 16rpx;
	border-radius: 20rpx;
	color: #fff;
	font-weight: 500;
}

/* 官方图片区域 */
.box-image-section {
	margin: 0 -30rpx 20rpx;
	background: linear-gradient(135deg, #f5f7fa 0%, #e4e7ed 100%);
	position: relative;
}

.box-image-wrapper {
	max-height: 300rpx;
	overflow: hidden;
	transition: max-height 0.3s ease;
}

.box-image-wrapper.expanded {
	max-height: none;
}

.box-official-image {
	width: 100%;
	display: block;
}

/* 图片预览提示 */
.image-preview-hint {
	position: absolute;
	bottom: 60rpx;
	left: 50%;
	transform: translateX(-50%);
	background: rgba(0, 0, 0, 0.5);
	padding: 8rpx 20rpx;
	border-radius: 20rpx;
	opacity: 0;
	transition: opacity 0.3s;
}

.box-image-wrapper:active .image-preview-hint,
.box-image-wrapper:hover .image-preview-hint {
	opacity: 1;
}

.preview-hint-text {
	font-size: 22rpx;
	color: #fff;
}

/* 展开/收起按钮 */
.image-expand-btn {
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 16rpx 0;
	background: linear-gradient(to bottom, rgba(255,255,255,0) 0%, rgba(255,255,255,0.9) 30%, #fff 100%);
	position: absolute;
	bottom: 0;
	left: 0;
	right: 0;
	cursor: pointer;
}

.box-image-wrapper.expanded + .image-expand-btn {
	position: relative;
	background: #f8fafc;
	border-top: 1rpx solid #e0e0e0;
}

.expand-icon {
	font-size: 24rpx;
	color: #409EFF;
	margin-right: 8rpx;
}

.expand-text {
	font-size: 26rpx;
	color: #409EFF;
	font-weight: 500;
}

/* 基本信息网格 */
.box-info-grid {
	display: grid;
	grid-template-columns: repeat(2, 1fr);
	gap: 20rpx;
	margin-bottom: 25rpx;
	padding: 20rpx;
	background-color: #f8fafc;
	border-radius: 12rpx;
}

.info-item {
	display: flex;
	flex-direction: column;
	gap: 8rpx;
}

.info-label {
	font-size: 24rpx;
	color: #999;
}

.info-value {
	font-size: 28rpx;
	color: #333;
	font-weight: 500;
}

/* 复刻信息 */
.replicate-section {
	flex-direction: column;
}
.replicate-list {
	display: flex;
	flex-direction: column;
	margin-top: 6rpx;
}
.replicate-line {
	font-size: 24rpx;
	color: #67C23A;
	line-height: 1.6;
}
.replicate-line-empty {
	font-size: 24rpx;
	color: #999;
	margin-top: 6rpx;
}

/* 紧凑型干员网格 */
.characters-grid-compact {
	display: grid;
	grid-template-columns: repeat(2, 1fr);
	gap: 16rpx;
	margin-bottom: 20rpx;
}

.character-item-compact {
	display: flex;
	align-items: center;
	background-color: #f8fafc;
	border-radius: 12rpx;
	padding: 12rpx;
	transition: all 0.2s;
}

.character-item-compact:active {
	background-color: #e8f4ff;
	transform: scale(0.98);
}

.character-avatar-wrap {
	position: relative;
	margin-right: 12rpx;
	flex-shrink: 0;
}

.character-avatar-compact {
	width: 60rpx;
	height: 60rpx;
	border-radius: 8rpx;
	border: 1rpx solid #e0e0e0;
}

.character-info-compact {
	flex: 1;
	min-width: 0;
}

.character-name-compact {
	font-size: 26rpx;
	color: #333;
	font-weight: 600;
	display: block;
	margin-bottom: 4rpx;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.elite-tag-compact {
	font-size: 20rpx;
	color: #E6A23C;
	background: rgba(230, 162, 60, 0.1);
	padding: 2rpx 8rpx;
	border-radius: 4rpx;
}

/* 收藏指示器 */
.favorite-indicator {
	position: absolute;
	bottom: -4rpx;
	right: -4rpx;
	width: 28rpx;
	height: 28rpx;
	background-color: #f0f0f0;
	color: #666;
	border-radius: 50%;
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 18rpx;
	border: 2rpx solid #fff;
	z-index: 3;
}

.favorite-indicator.favorited {
	background-color: #E6A23C;
	color: #fff;
}

/* 操作按钮 */
.box-card-actions,
.character-card-actions {
	display: flex;
	gap: 20rpx;
	padding-top: 20rpx;
	border-top: 1rpx solid #f0f0f0;
}

.action-btn {
	flex: 1;
	font-size: 26rpx;
	padding: 16rpx 0;
	border-radius: 10rpx;
	text-align: center;
	font-weight: 500;
	border: none;
	background: transparent;
}

.action-btn.favorite-btn {
	background-color: #f0f0f0;
	color: #666;
}

.action-btn.favorite-btn.favorited {
	background-color: #E6A23C;
	color: #fff;
}

.action-btn.feedback-btn {
	background-color: #67C23A;
	color: #fff;
}

/* 干员查询结果卡片 */
.character-card-header {
	display: flex;
	align-items: center;
	margin-bottom: 20rpx;
	padding-bottom: 15rpx;
	border-bottom: 2rpx solid #f0f0f0;
}

.character-avatar-large {
	width: 100rpx;
	height: 100rpx;
	border-radius: 12rpx;
	border: 2rpx solid #e0e0e0;
	margin-right: 20rpx;
}

.character-info-main {
	flex: 1;
}

.character-name-main {
	font-size: 36rpx;
	font-weight: bold;
	color: #333;
	display: block;
	margin-bottom: 8rpx;
}

/* 盒号标签列表 */
.box-tags-section {
	margin-bottom: 20rpx;
}

.section-label {
	font-size: 26rpx;
	color: #666;
	margin-bottom: 15rpx;
	display: block;
}

.box-tags-list {
	display: flex;
	flex-wrap: wrap;
	gap: 12rpx;
}

.box-tag {
	display: flex;
	align-items: center;
	background-color: #e8f4ff;
	padding: 12rpx 20rpx;
	border-radius: 8rpx;
	transition: all 0.2s;
}

.box-tag:active {
	background-color: #409EFF;
}

.box-tag-text {
	font-size: 28rpx;
	color: #409EFF;
	font-weight: 500;
}

.box-tag:active .box-tag-text {
	color: #fff;
}

.box-tag-arrow {
	font-size: 20rpx;
	color: #409EFF;
	margin-left: 8rpx;
}

.box-tag:active .box-tag-arrow {
	color: #fff;
}

/* 主题适配 - 简单主题 */
.container.theme-simple .result-item.box-card {
	background-color: #fff;
	border: 1rpx solid #e0e0e0;
	box-shadow: none;
}/* 主题适配 - 结缘主题 */
.container.theme-jieyuan .result-item.box-card {
	background: #fff;
	border: 1rpx solid rgba(226, 88, 132, 0.15);
}

.container.theme-jieyuan .box-card-title {
	color: #e25884;
}

.container.theme-jieyuan .box-tag {
	background-color: rgba(226, 88, 132, 0.1);
}

.container.theme-jieyuan .box-tag-text {
	color: #e25884;
}

.container.theme-jieyuan .box-tag:active {
	background-color: #e25884;
}

.container.theme-jieyuan .box-tag:active .box-tag-text,
.container.theme-jieyuan .box-tag:active .box-tag-arrow {
	color: #fff;
}

/* ========== 卡片样式（同步 list.vue）========== */

/* 结果项卡片 */
.result-item.box-card {
	background-color: #fff;
	border-radius: 20rpx;
	padding: 30rpx;
	box-shadow: 0 4rpx 20rpx rgba(0, 0, 0, 0.08);
	overflow: hidden;
	margin-bottom: 20rpx;
}

/* 卡片头部 */
.box-card-header {
	display: flex;
	justify-content: space-between;
	align-items: center;
	margin-bottom: 20rpx;
	padding-bottom: 15rpx;
	border-bottom: 2rpx solid #f0f0f0;
}

.box-card-title {
	font-size: 36rpx;
	font-weight: bold;
	color: #409EFF;
}

.box-card-type {
	font-size: 22rpx;
	padding: 6rpx 16rpx;
	border-radius: 20rpx;
	color: #fff;
	font-weight: 500;
}

/* 官方图片区域 */
.box-image-section {
	margin: 0 -30rpx 20rpx;
	background: linear-gradient(135deg, #f5f7fa 0%, #e4e7ed 100%);
	position: relative;
}

.box-image-wrapper {
	max-height: 300rpx;
	overflow: hidden;
	transition: max-height 0.3s ease;
}

.box-image-wrapper.expanded {
	max-height: none;
}

.box-official-image {
	width: 100%;
	display: block;
}

/* 图片预览提示 */
.image-preview-hint {
	position: absolute;
	bottom: 60rpx;
	left: 50%;
	transform: translateX(-50%);
	background: rgba(0, 0, 0, 0.5);
	padding: 8rpx 20rpx;
	border-radius: 20rpx;
	opacity: 0;
	transition: opacity 0.3s;
}

.box-image-wrapper:active .image-preview-hint,
.box-image-wrapper:hover .image-preview-hint {
	opacity: 1;
}

.preview-hint-text {
	font-size: 22rpx;
	color: #fff;
}

/* 展开/收起按钮 */
.image-expand-btn {
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 16rpx 0;
	background: linear-gradient(to bottom, rgba(255,255,255,0) 0%, rgba(255,255,255,0.9) 30%, #fff 100%);
	position: absolute;
	bottom: 0;
	left: 0;
	right: 0;
	cursor: pointer;
}

.box-image-wrapper.expanded + .image-expand-btn {
	position: relative;
	background: #f8fafc;
	border-top: 1rpx solid #e0e0e0;
}

.expand-icon {
	font-size: 24rpx;
	color: #409EFF;
	margin-right: 8rpx;
}

.expand-text {
	font-size: 26rpx;
	color: #409EFF;
	font-weight: 500;
}

/* 基本信息网格 */
.box-info-grid {
	display: grid;
	grid-template-columns: repeat(2, 1fr);
	gap: 20rpx;
	margin-bottom: 25rpx;
	padding: 20rpx;
	background-color: #f8fafc;
	border-radius: 12rpx;
}

.info-item {
	display: flex;
	flex-direction: column;
	gap: 8rpx;
}

.info-label {
	font-size: 24rpx;
	color: #999;
}

.info-value {
	font-size: 28rpx;
	color: #333;
	font-weight: 500;
}

/* 复刻信息 */
.replicate-section {
	flex-direction: column;
}
.replicate-list {
	display: flex;
	flex-direction: column;
	margin-top: 6rpx;
}
.replicate-line {
	font-size: 24rpx;
	color: #67C23A;
	line-height: 1.6;
}
.replicate-line-empty {
	font-size: 24rpx;
	color: #999;
	margin-top: 6rpx;
}

/* 紧凑型干员网格 */
.characters-grid-compact {
	display: grid;
	grid-template-columns: repeat(2, 1fr);
	gap: 16rpx;
	margin-bottom: 20rpx;
}

.character-item-compact {
	display: flex;
	align-items: center;
	background-color: #f8fafc;
	border-radius: 12rpx;
	padding: 12rpx;
	transition: all 0.2s;
}

.character-item-compact:active {
	background-color: #e8f4ff;
	transform: scale(0.98);
}

.character-avatar-wrap {
	position: relative;
	margin-right: 12rpx;
	flex-shrink: 0;
}

.character-avatar-compact {
	width: 60rpx;
	height: 60rpx;
	border-radius: 8rpx;
	border: 1rpx solid #e0e0e0;
}

.character-info-compact {
	flex: 1;
	min-width: 0;
}

.character-name-compact {
	font-size: 26rpx;
	color: #333;
	font-weight: 600;
	display: block;
	margin-bottom: 4rpx;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.elite-tag-compact {
	font-size: 20rpx;
	color: #E6A23C;
	background: rgba(230, 162, 60, 0.1);
	padding: 2rpx 8rpx;
	border-radius: 4rpx;
}

/* 收藏指示器 */
.favorite-indicator {
	position: absolute;
	bottom: -4rpx;
	right: -4rpx;
	width: 28rpx;
	height: 28rpx;
	background-color: #f0f0f0;
	color: #666;
	border-radius: 50%;
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 18rpx;
	border: 2rpx solid #fff;
	z-index: 3;
}

.favorite-indicator.favorited {
	background-color: #E6A23C;
	color: #fff;
}

/* 操作按钮 */
.box-card-actions,
.character-card-actions {
	display: flex;
	gap: 20rpx;
	padding-top: 20rpx;
	border-top: 1rpx solid #f0f0f0;
}

.action-btn {
	flex: 1;
	font-size: 26rpx;
	padding: 16rpx 0;
	border-radius: 10rpx;
	text-align: center;
	font-weight: 500;
	border: none;
	background: transparent;
}

.action-btn.favorite-btn {
	background-color: #f0f0f0;
	color: #666;
}

.action-btn.favorite-btn.favorited {
	background-color: #E6A23C;
	color: #fff;
}

.action-btn.feedback-btn {
	background-color: #67C23A;
	color: #fff;
}

/* 干员查询结果卡片 */
.character-card-header {
	display: flex;
	align-items: center;
	margin-bottom: 20rpx;
	padding-bottom: 15rpx;
	border-bottom: 2rpx solid #f0f0f0;
}

.character-avatar-large {
	width: 100rpx;
	height: 100rpx;
	border-radius: 12rpx;
	border: 2rpx solid #e0e0e0;
	margin-right: 20rpx;
}

.character-info-main {
	flex: 1;
}

.character-name-main {
	font-size: 36rpx;
	font-weight: bold;
	color: #333;
	display: block;
	margin-bottom: 8rpx;
}

/* 盒号标签列表 */
.box-tags-section {
	margin-bottom: 20rpx;
}

.section-label {
	font-size: 26rpx;
	color: #666;
	margin-bottom: 15rpx;
	display: block;
}

.box-tags-list {
	display: flex;
	flex-wrap: wrap;
	gap: 12rpx;
}

.box-tag {
	display: flex;
	align-items: center;
	background-color: #e8f4ff;
	padding: 12rpx 20rpx;
	border-radius: 8rpx;
	transition: all 0.2s;
}

.box-tag:active {
	background-color: #409EFF;
}

.box-tag-text {
	font-size: 28rpx;
	color: #409EFF;
	font-weight: 500;
}

.box-tag:active .box-tag-text {
	color: #fff;
}

.box-tag-arrow {
	font-size: 20rpx;
	color: #409EFF;
	margin-left: 8rpx;
}

.box-tag:active .box-tag-arrow {
	color: #fff;
}

/* 主题适配 - 简单主题 */
.container.theme-simple .result-item.box-card {
	background-color: #fff;
	border: 1rpx solid #e0e0e0;
	box-shadow: none;
}/* 主题适配 - 结缘主题 */
.container.theme-jieyuan .result-item.box-card {
	background: #fff;
	border: 1rpx solid rgba(226, 88, 132, 0.15);
}

.container.theme-jieyuan .box-card-title {
	color: #e25884;
}

.container.theme-jieyuan .box-tag {
	background-color: rgba(226, 88, 132, 0.1);
}

.container.theme-jieyuan .box-tag-text {
	color: #e25884;
}

.container.theme-jieyuan .box-tag:active {
	background-color: #e25884;
}

.container.theme-jieyuan .box-tag:active .box-tag-text,
.container.theme-jieyuan .box-tag:active .box-tag-arrow {
	color: #fff;
}

/* ========== 卡片样式（同步 list.vue）========== */

/* 结果项卡片 */
.result-item.box-card {
	background-color: #fff;
	border-radius: 20rpx;
	padding: 30rpx;
	box-shadow: 0 4rpx 20rpx rgba(0, 0, 0, 0.08);
	overflow: hidden;
	margin-bottom: 20rpx;
}

/* 卡片头部 */
.box-card-header {
	display: flex;
	justify-content: space-between;
	align-items: center;
	margin-bottom: 20rpx;
	padding-bottom: 15rpx;
	border-bottom: 2rpx solid #f0f0f0;
}

.box-card-title {
	font-size: 36rpx;
	font-weight: bold;
	color: #409EFF;
}

.box-card-type {
	font-size: 22rpx;
	padding: 6rpx 16rpx;
	border-radius: 20rpx;
	color: #fff;
	font-weight: 500;
}

/* 官方图片区域 */
.box-image-section {
	margin: 0 -30rpx 20rpx;
	background: linear-gradient(135deg, #f5f7fa 0%, #e4e7ed 100%);
	position: relative;
}

.box-image-wrapper {
	max-height: 300rpx;
	overflow: hidden;
	transition: max-height 0.3s ease;
}

.box-image-wrapper.expanded {
	max-height: none;
}

.box-official-image {
	width: 100%;
	display: block;
}

/* 图片预览提示 */
.image-preview-hint {
	position: absolute;
	bottom: 60rpx;
	left: 50%;
	transform: translateX(-50%);
	background: rgba(0, 0, 0, 0.5);
	padding: 8rpx 20rpx;
	border-radius: 20rpx;
	opacity: 0;
	transition: opacity 0.3s;
}

.box-image-wrapper:active .image-preview-hint,
.box-image-wrapper:hover .image-preview-hint {
	opacity: 1;
}

.preview-hint-text {
	font-size: 22rpx;
	color: #fff;
}

/* 展开/收起按钮 */
.image-expand-btn {
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 16rpx 0;
	background: linear-gradient(to bottom, rgba(255,255,255,0) 0%, rgba(255,255,255,0.9) 30%, #fff 100%);
	position: absolute;
	bottom: 0;
	left: 0;
	right: 0;
	cursor: pointer;
}

.box-image-wrapper.expanded + .image-expand-btn {
	position: relative;
	background: #f8fafc;
	border-top: 1rpx solid #e0e0e0;
}

.expand-icon {
	font-size: 24rpx;
	color: #409EFF;
	margin-right: 8rpx;
}

.expand-text {
	font-size: 26rpx;
	color: #409EFF;
	font-weight: 500;
}

/* 基本信息网格 */
.box-info-grid {
	display: grid;
	grid-template-columns: repeat(2, 1fr);
	gap: 20rpx;
	margin-bottom: 25rpx;
	padding: 20rpx;
	background-color: #f8fafc;
	border-radius: 12rpx;
}

.info-item {
	display: flex;
	flex-direction: column;
	gap: 8rpx;
}

.info-label {
	font-size: 24rpx;
	color: #999;
}

.info-value {
	font-size: 28rpx;
	color: #333;
	font-weight: 500;
}

/* 复刻信息 */
.replicate-section {
	flex-direction: column;
}
.replicate-list {
	display: flex;
	flex-direction: column;
	margin-top: 6rpx;
}
.replicate-line {
	font-size: 24rpx;
	color: #67C23A;
	line-height: 1.6;
}
.replicate-line-empty {
	font-size: 24rpx;
	color: #999;
	margin-top: 6rpx;
}

/* 紧凑型干员网格 */
.characters-grid-compact {
	display: grid;
	grid-template-columns: repeat(2, 1fr);
	gap: 16rpx;
	margin-bottom: 20rpx;
}

.character-item-compact {
	display: flex;
	align-items: center;
	background-color: #f8fafc;
	border-radius: 12rpx;
	padding: 12rpx;
	transition: all 0.2s;
}

.character-item-compact:active {
	background-color: #e8f4ff;
	transform: scale(0.98);
}

.character-avatar-wrap {
	position: relative;
	margin-right: 12rpx;
	flex-shrink: 0;
}

.character-avatar-compact {
	width: 60rpx;
	height: 60rpx;
	border-radius: 8rpx;
	border: 1rpx solid #e0e0e0;
}

.character-info-compact {
	flex: 1;
	min-width: 0;
}

.character-name-compact {
	font-size: 26rpx;
	color: #333;
	font-weight: 600;
	display: block;
	margin-bottom: 4rpx;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.elite-tag-compact {
	font-size: 20rpx;
	color: #E6A23C;
	background: rgba(230, 162, 60, 0.1);
	padding: 2rpx 8rpx;
	border-radius: 4rpx;
}

/* 收藏指示器 */
.favorite-indicator {
	position: absolute;
	bottom: -4rpx;
	right: -4rpx;
	width: 28rpx;
	height: 28rpx;
	background-color: #f0f0f0;
	color: #666;
	border-radius: 50%;
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 18rpx;
	border: 2rpx solid #fff;
	z-index: 3;
}

.favorite-indicator.favorited {
	background-color: #E6A23C;
	color: #fff;
}

/* 操作按钮 */
.box-card-actions,
.character-card-actions {
	display: flex;
	gap: 20rpx;
	padding-top: 20rpx;
	border-top: 1rpx solid #f0f0f0;
}

.action-btn {
	flex: 1;
	font-size: 26rpx;
	padding: 16rpx 0;
	border-radius: 10rpx;
	text-align: center;
	font-weight: 500;
	border: none;
	background: transparent;
}

.action-btn.favorite-btn {
	background-color: #f0f0f0;
	color: #666;
}

.action-btn.favorite-btn.favorited {
	background-color: #E6A23C;
	color: #fff;
}

.action-btn.feedback-btn {
	background-color: #67C23A;
	color: #fff;
}

/* 干员查询结果卡片 */
.character-card-header {
	display: flex;
	align-items: center;
	margin-bottom: 20rpx;
	padding-bottom: 15rpx;
	border-bottom: 2rpx solid #f0f0f0;
}

.character-avatar-large {
	width: 100rpx;
	height: 100rpx;
	border-radius: 12rpx;
	border: 2rpx solid #e0e0e0;
	margin-right: 20rpx;
}

.character-info-main {
	flex: 1;
}

.character-name-main {
	font-size: 36rpx;
	font-weight: bold;
	color: #333;
	display: block;
	margin-bottom: 8rpx;
}

/* 盒号标签列表 */
.box-tags-section {
	margin-bottom: 20rpx;
}

.section-label {
	font-size: 26rpx;
	color: #666;
	margin-bottom: 15rpx;
	display: block;
}

.box-tags-list {
	display: flex;
	flex-wrap: wrap;
	gap: 12rpx;
}

.box-tag {
	display: flex;
	align-items: center;
	background-color: #e8f4ff;
	padding: 12rpx 20rpx;
	border-radius: 8rpx;
	transition: all 0.2s;
}

.box-tag:active {
	background-color: #409EFF;
}

.box-tag-text {
	font-size: 28rpx;
	color: #409EFF;
	font-weight: 500;
}

.box-tag:active .box-tag-text {
	color: #fff;
}

.box-tag-arrow {
	font-size: 20rpx;
	color: #409EFF;
	margin-left: 8rpx;
}

.box-tag:active .box-tag-arrow {
	color: #fff;
}

/* 主题适配 - 简单主题 */
.container.theme-simple .result-item.box-card {
	background-color: #fff;
	border: 1rpx solid #e0e0e0;
	box-shadow: none;
}/* 主题适配 - 结缘主题 */
.container.theme-jieyuan .result-item.box-card {
	background: #fff;
	border: 1rpx solid rgba(226, 88, 132, 0.15);
}

.container.theme-jieyuan .box-card-title {
	color: #e25884;
}

.container.theme-jieyuan .box-tag {
	background-color: rgba(226, 88, 132, 0.1);
}

.container.theme-jieyuan .box-tag-text {
	color: #e25884;
}

.container.theme-jieyuan .box-tag:active {
	background-color: #e25884;
}

.container.theme-jieyuan .box-tag:active .box-tag-text,
.container.theme-jieyuan .box-tag:active .box-tag-arrow {
	color: #fff;
}

/* ========== 卡片样式（同步 list.vue）========== */

/* 结果项卡片 */
.result-item.box-card {
	background-color: #fff;
	border-radius: 20rpx;
	padding: 30rpx;
	box-shadow: 0 4rpx 20rpx rgba(0, 0, 0, 0.08);
	overflow: hidden;
	margin-bottom: 20rpx;
}

/* 卡片头部 */
.box-card-header {
	display: flex;
	justify-content: space-between;
	align-items: center;
	margin-bottom: 20rpx;
	padding-bottom: 15rpx;
	border-bottom: 2rpx solid #f0f0f0;
}

.box-card-title {
	font-size: 36rpx;
	font-weight: bold;
	color: #409EFF;
}

.box-card-type {
	font-size: 22rpx;
	padding: 6rpx 16rpx;
	border-radius: 20rpx;
	color: #fff;
	font-weight: 500;
}

/* 官方图片区域 */
.box-image-section {
	margin: 0 -30rpx 20rpx;
	background: linear-gradient(135deg, #f5f7fa 0%, #e4e7ed 100%);
	position: relative;
}

.box-image-wrapper {
	max-height: 300rpx;
	overflow: hidden;
	transition: max-height 0.3s ease;
}

.box-image-wrapper.expanded {
	max-height: none;
}

.box-official-image {
	width: 100%;
	display: block;
}

/* 图片预览提示 */
.image-preview-hint {
	position: absolute;
	bottom: 60rpx;
	left: 50%;
	transform: translateX(-50%);
	background: rgba(0, 0, 0, 0.5);
	padding: 8rpx 20rpx;
	border-radius: 20rpx;
	opacity: 0;
	transition: opacity 0.3s;
}

.box-image-wrapper:active .image-preview-hint,
.box-image-wrapper:hover .image-preview-hint {
	opacity: 1;
}

.preview-hint-text {
	font-size: 22rpx;
	color: #fff;
}

/* 展开/收起按钮 */
.image-expand-btn {
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 16rpx 0;
	background: linear-gradient(to bottom, rgba(255,255,255,0) 0%, rgba(255,255,255,0.9) 30%, #fff 100%);
	position: absolute;
	bottom: 0;
	left: 0;
	right: 0;
	cursor: pointer;
}

.box-image-wrapper.expanded + .image-expand-btn {
	position: relative;
	background: #f8fafc;
	border-top: 1rpx solid #e0e0e0;
}

.expand-icon {
	font-size: 24rpx;
	color: #409EFF;
	margin-right: 8rpx;
}

.expand-text {
	font-size: 26rpx;
	color: #409EFF;
	font-weight: 500;
}

/* 基本信息网格 */
.box-info-grid {
	display: grid;
	grid-template-columns: repeat(2, 1fr);
	gap: 20rpx;
	margin-bottom: 25rpx;
	padding: 20rpx;
	background-color: #f8fafc;
	border-radius: 12rpx;
}

.info-item {
	display: flex;
	flex-direction: column;
	gap: 8rpx;
}

.info-label {
	font-size: 24rpx;
	color: #999;
}

.info-value {
	font-size: 28rpx;
	color: #333;
	font-weight: 500;
}

/* 复刻信息 */
.replicate-section {
	flex-direction: column;
}
.replicate-list {
	display: flex;
	flex-direction: column;
	margin-top: 6rpx;
}
.replicate-line {
	font-size: 24rpx;
	color: #67C23A;
	line-height: 1.6;
}
.replicate-line-empty {
	font-size: 24rpx;
	color: #999;
	margin-top: 6rpx;
}

/* 紧凑型干员网格 */
.characters-grid-compact {
	display: grid;
	grid-template-columns: repeat(2, 1fr);
	gap: 16rpx;
	margin-bottom: 20rpx;
}

.character-item-compact {
	display: flex;
	align-items: center;
	background-color: #f8fafc;
	border-radius: 12rpx;
	padding: 12rpx;
	transition: all 0.2s;
}

.character-item-compact:active {
	background-color: #e8f4ff;
	transform: scale(0.98);
}

.character-avatar-wrap {
	position: relative;
	margin-right: 12rpx;
	flex-shrink: 0;
}

.character-avatar-compact {
	width: 60rpx;
	height: 60rpx;
	border-radius: 8rpx;
	border: 1rpx solid #e0e0e0;
}

.character-info-compact {
	flex: 1;
	min-width: 0;
}

.character-name-compact {
	font-size: 26rpx;
	color: #333;
	font-weight: 600;
	display: block;
	margin-bottom: 4rpx;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.elite-tag-compact {
	font-size: 20rpx;
	color: #E6A23C;
	background: rgba(230, 162, 60, 0.1);
	padding: 2rpx 8rpx;
	border-radius: 4rpx;
}

/* 收藏指示器 */
.favorite-indicator {
	position: absolute;
	bottom: -4rpx;
	right: -4rpx;
	width: 28rpx;
	height: 28rpx;
	background-color: #f0f0f0;
	color: #666;
	border-radius: 50%;
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 18rpx;
	border: 2rpx solid #fff;
	z-index: 3;
}

.favorite-indicator.favorited {
	background-color: #E6A23C;
	color: #fff;
}

/* 操作按钮 */
.box-card-actions,
.character-card-actions {
	display: flex;
	gap: 20rpx;
	padding-top: 20rpx;
	border-top: 1rpx solid #f0f0f0;
}

.action-btn {
	flex: 1;
	font-size: 26rpx;
	padding: 16rpx 0;
	border-radius: 10rpx;
	text-align: center;
	font-weight: 500;
	border: none;
	background: transparent;
}

.action-btn.favorite-btn {
	background-color: #f0f0f0;
	color: #666;
}

.action-btn.favorite-btn.favorited {
	background-color: #E6A23C;
	color: #fff;
}

.action-btn.feedback-btn {
	background-color: #67C23A;
	color: #fff;
}

/* 干员查询结果卡片 */
.character-card-header {
	display: flex;
	align-items: center;
	margin-bottom: 20rpx;
	padding-bottom: 15rpx;
	border-bottom: 2rpx solid #f0f0f0;
}

.character-avatar-large {
	width: 100rpx;
	height: 100rpx;
	border-radius: 12rpx;
	border: 2rpx solid #e0e0e0;
	margin-right: 20rpx;
}

.character-info-main {
	flex: 1;
}

.character-name-main {
	font-size: 36rpx;
	font-weight: bold;
	color: #333;
	display: block;
	margin-bottom: 8rpx;
}

/* 盒号标签列表 */
.box-tags-section {
	margin-bottom: 20rpx;
}

.section-label {
	font-size: 26rpx;
	color: #666;
	margin-bottom: 15rpx;
	display: block;
}

.box-tags-list {
	display: flex;
	flex-wrap: wrap;
	gap: 12rpx;
}

.box-tag {
	display: flex;
	align-items: center;
	background-color: #e8f4ff;
	padding: 12rpx 20rpx;
	border-radius: 8rpx;
	transition: all 0.2s;
}

.box-tag:active {
	background-color: #409EFF;
}

.box-tag-text {
	font-size: 28rpx;
	color: #409EFF;
	font-weight: 500;
}

.box-tag:active .box-tag-text {
	color: #fff;
}

.box-tag-arrow {
	font-size: 20rpx;
	color: #409EFF;
	margin-left: 8rpx;
}

.box-tag:active .box-tag-arrow {
	color: #fff;
}

/* 主题适配 - 简单主题 */
.container.theme-simple .result-item.box-card {
	background-color: #fff;
	border: 1rpx solid #e0e0e0;
	box-shadow: none;
}/* 主题适配 - 结缘主题 */
.container.theme-jieyuan .result-item.box-card {
	background: #fff;
	border: 1rpx solid rgba(226, 88, 132, 0.15);
}

.container.theme-jieyuan .box-card-title {
	color: #e25884;
}

.container.theme-jieyuan .box-tag {
	background-color: rgba(226, 88, 132, 0.1);
}

.container.theme-jieyuan .box-tag-text {
	color: #e25884;
}

.container.theme-jieyuan .box-tag:active {
	background-color: #e25884;
}

.container.theme-jieyuan .box-tag:active .box-tag-text,
.container.theme-jieyuan .box-tag:active .box-tag-arrow {
	color: #fff;
}

/* ========== 盒号详情弹窗（同步 list.vue 卡片样式）========== */
.box-detail-modal {
	position: fixed;
	top: 0;
	left: 0;
	right: 0;
	bottom: 0;
	background: rgba(0, 0, 0, 0.6);
	/* 搜索栏是 1001~1003，弹窗必须压在它上面 */
	z-index: 10000;
	display: flex;
	align-items: center;
	justify-content: center;
}

.box-detail-content {
	background-color: #fff;
	border-radius: 20rpx;
	width: 90%;
	max-width: 650rpx;
	max-height: 85vh;
	display: flex;
	flex-direction: column;
	overflow: hidden;
}

.box-detail-header {
	display: flex;
	justify-content: space-between;
	align-items: center;
	margin-bottom: 20rpx;
	padding-bottom: 15rpx;
	border-bottom: 2rpx solid #f0f0f0;
}
.box-detail-header-left {
	display: flex;
	align-items: center;
	gap: 12rpx;
	flex: 1;
	min-width: 0;
}
.box-detail-title {
	font-size: 36rpx;
	font-weight: bold;
	color: #409EFF;
}
.box-detail-type-tag {
	font-size: 22rpx;
	padding: 4rpx 16rpx;
	border-radius: 20rpx;
	background-color: #409EFF;
	color: #fff;
	flex-shrink: 0;
}
.box-detail-type-tag.tag-whitelist {
	background-color: #67c23a;
}
.box-detail-type-tag.tag-special {
	background-color: #e6a23c;
}
.box-detail-type-tag.tag-ambience {
	background-color: #909399;
}

/* .box-detail-title unified above */

.box-detail-body {
	flex: 1;
	padding: 30rpx;
	max-height: 60vh;
}

.box-detail-footer {
	display: flex;
	gap: 20rpx;
	padding: 20rpx 30rpx;
	border-top: 1rpx solid #f0f0f0;
}.container.theme-jieyuan .box-detail-content {
	background: #fff;
	border: 1rpx solid rgba(226, 88, 132, 0.15);
}

		/* 搜索栏扫码按钮 */
		.scan-btn-icon {
			width: 64rpx;
			height: 64rpx;
			margin-left: 16rpx;
			display: flex;
			align-items: center;
			justify-content: center;
			flex-shrink: 0;
		}
		.scan-btn-icon-img {
			width: 48rpx;
			height: 48rpx;
		}

		/* 干员跨盒查询弹窗 */
		.char-boxes-modal {
			background-color: #ffffff;
			border-radius: 24rpx;
			width: 80%;
			max-width: 600rpx;
			max-height: 70vh;
			display: flex;
			flex-direction: column;
			overflow: hidden;
		}
		.char-boxes-header {
			display: flex;
			justify-content: space-between;
			align-items: center;
			padding: 30rpx;
			border-bottom: 1rpx solid #f0f0f0;
		}
		.char-boxes-title {
			font-size: 30rpx;
			font-weight: bold;
			color: #333;
		}
		.char-boxes-body {
			padding: 20rpx 30rpx;
		}
		.char-boxes-empty {
			text-align: center;
			color: #999;
			font-size: 26rpx;
			padding: 40rpx 0;
		}
		.char-box-chip {
			display: flex;
			justify-content: space-between;
			align-items: center;
			padding: 26rpx 24rpx;
			margin-bottom: 16rpx;
			background-color: #f5f6f8;
			border-radius: 12rpx;
		}
		.char-box-chip:active {
			background-color: #e8f4ff;
		}
		.char-box-chip-text {
			font-size: 30rpx;
			color: #409EFF;
			font-weight: bold;
		}
		.char-box-chip-arrow {
			font-size: 24rpx;
			color: #999;
		}

		/* 通用弹窗遮罩（跨盒查询弹窗复用） */
		.modal-mask {
			position: fixed;
			top: 0;
			left: 0;
			right: 0;
			bottom: 0;
			background-color: rgba(0, 0, 0, 0.5);
			display: flex;
			align-items: center;
			justify-content: center;
			/* 同上：要压住搜索栏 */
			z-index: 10000;
		}
		.modal-close {
			font-size: 36rpx;
			color: #999;
			padding: 0 10rpx;
		}

	/* 隐私协议弹窗 */

	/* ===== 干员属性筛选（折叠面板） ===== */
	.facet-toggle {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 20rpx 24rpx;
		border-radius: 12rpx;
		background: #f7f8fa;
	}

	.facet-toggle-right {
		display: flex;
		align-items: center;
	}

	.facet-count {
		margin-right: 10rpx;
		padding: 2rpx 12rpx;
		border-radius: 999rpx;
		font-size: 20rpx;
		color: #007aff;
		background: rgba(0, 122, 255, 0.1);
	}

	.facet-arrow {
		font-size: 32rpx;
		color: #bbb;
		transition: transform 0.2s;
	}

	.facet-arrow.open {
		transform: rotate(90deg);
	}

	.facet-panel {
		margin-top: 16rpx;
		padding: 0 4rpx;
	}

	.facet-group {
		padding: 12rpx 0;
		border-bottom: 1rpx dashed #eee;
	}

	.facet-group:last-child {
		border-bottom: none;
	}

	.facet-group-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 10rpx;
	}

	.facet-group-title {
		font-size: 24rpx;
		font-weight: 600;
		color: #444;
	}

	.facet-ops {
		display: flex;
		align-items: center;
	}

	.facet-op {
		margin-left: 24rpx;
		padding: 2rpx 0;
		font-size: 22rpx;
		color: #999;
	}

	.facet-summary {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin: 0 0 16rpx;
		padding: 14rpx 18rpx;
		border-radius: 10rpx;
		background: rgba(0, 122, 255, 0.06);
	}

	.facet-summary-text {
		font-size: 22rpx;
		color: #007aff;
	}

	.facet-summary-clear {
		margin-left: 16rpx;
		font-size: 22rpx;
		color: #007aff;
		text-decoration: underline;
	}

	.facet-chips {
		display: flex;
		flex-wrap: wrap;
	}

	.facet-chip {
		margin: 0 12rpx 12rpx 0;
		padding: 10rpx 20rpx;
		border-radius: 8rpx;
		font-size: 23rpx;
		line-height: 1.3;
		color: #555;
		background: #f2f3f5;
		border: 1rpx solid transparent;
	}

	.facet-chip.active {
		color: #007aff;
		background: rgba(0, 122, 255, 0.08);
		border-color: #007aff;
	}

	.facet-tip {
		display: block;
		padding: 12rpx 0 4rpx;
		font-size: 21rpx;
		line-height: 1.6;
		color: #999;
	}

	/* 高级筛选弹窗：关闭按钮固定贴右 */
	.advanced-filter-modal .close-btn {
		margin-left: auto !important;
		margin-right: 0 !important;
		flex-shrink: 0;
	}

	/* ===== 高级筛选弹窗：滚动修复 =====
	 * 问题：scroll-view 在 App 端没有确定高度就滚不动 —— 内容一多会直接顶开卡片，
	 * 底部被 overflow:hidden 裁掉，手指也滑不动。
	 * 处理：默认按内容撑开（flex:0 0 auto）先量出真实高度，超过卡片能给的余量时，
	 * 由 layoutFilterBody() 写入固定像素高（行内 style），scroll-view 内部才滚得动。
	 */
	.advanced-filter-modal .modal-header,
	.advanced-filter-modal .modal-footer {
		flex-shrink: 0;
	}

	.advanced-filter-modal .modal-body {
		/* 高度由 layoutFilterBody() 实测后写入行内样式，
		   这里只保证在未写入前按内容撑开（不要用 flex:1，否则量不到真实内容高度） */
		flex: 0 0 auto;
		min-height: 0;
		/* 行内 height 是含内边距的总高，必须 border-box */
		box-sizing: border-box;
		/* 内边距交给内层，滚动区高度计算才干净 */
		padding: 0 !important;
	}

	.advanced-filter-modal .filter-scroll-inner {
		padding: 30rpx 30rpx 48rpx;
	}

	/* 底部按钮区永远露出，不参与压缩 */
	.advanced-filter-modal .modal-footer {
		flex-shrink: 0;
	}

	.advanced-filter-modal .modal-footer {
		flex-wrap: wrap;
	}

	.footer-facet-hint {
		flex: 0 0 100%;
		font-size: 22rpx;
		color: #007aff;
		padding-bottom: 4rpx;
	}
	/* ==========================================================================
	   Windows 宽屏：搜索卡收成一条，按钮不再拉满整行
	   ========================================================================== */
	@media (min-width: 720px) {
		html.is-win-shell .container {
			padding: 22px 24px 40px;
		}

		html.is-win-shell .data-status,
		html.is-win-shell .update-section,
		html.is-win-shell .result-section,
		html.is-win-shell .empty-state {
			max-width: 880px;
			margin-left: auto;
			margin-right: auto;
		}

		html.is-win-shell .search-section {
			max-width: 1180px;
			margin-left: auto;
			margin-right: auto;
		}

		html.is-win-shell .search-section {
			display: block;
			background-color: transparent;
			padding: 0;
			border: 0;
			border-radius: 0;
			box-shadow: none;
			margin-bottom: 14px;
			overflow: visible;
		}

		html.is-win-shell .search-grid {
			flex-direction: row;
			align-items: flex-start;
			gap: 16px;
		}

		html.is-win-shell .search-pane {
			flex: 1 1 0;
			min-width: 0;
			padding: 18px 20px;
			border: 1px solid #e9edf3;
			border-radius: 14px;
			box-shadow: 0 2px 10px rgba(28, 34, 43, 0.04);
		}

		html.is-win-shell .pane-head {
			display: flex;
			gap: 10px;
			margin-bottom: 14px;
		}

		html.is-win-shell .pane-tabs {
			display: none;
		}

		html.is-win-shell .pane-search {
			flex-direction: row;
			align-items: center;
		}

		html.is-win-shell .pane-title {
			font-size: 14px;
		}

		html.is-win-shell .pane-sub {
			font-size: 11.5px;
		}

		html.is-win-shell .pane-body {
			margin-top: 16px;
		}

		html.is-win-shell .search-toolbar {
			margin-bottom: 12px;
		}

		html.is-win-shell .toolbar-hint {
			display: inline;
			font-size: 11.5px;
		}

		html.is-win-shell .search-row {
			flex: 1 1 100%;
			margin-bottom: 0;
			gap: 10px;
		}

		/* 双输入框：桌面端各占一整行，标签列固定宽度 */
		html.is-win-shell .search-field {
			flex: 1 1 100%;
			gap: 14px;
			margin-bottom: 12px;
		}

		html.is-win-shell .search-footer {
			flex: 1 1 100%;
		}

		html.is-win-shell .search-field-head {
			width: 68px;
		}

		html.is-win-shell .search-field-label {
			font-size: 13.5px;
		}

		html.is-win-shell .search-field-hint {
			font-size: 11px;
		}

		html.is-win-shell .field-btn {
			width: auto;
			flex: 0 0 auto;
			min-width: 84px;
			padding: 9px 18px;
			font-size: 13.5px;
			border-radius: 9px;
		}
		html.is-win-shell .toolbar-ocr-btn {
			height: auto;
			padding: 7px 12px;
			border-radius: 9px;
		}
		html.is-win-shell .toolbar-ocr-ic {
			width: 16px;
			height: 16px;
		}
		html.is-win-shell .toolbar-ocr-t {
			font-size: 13px;
		}

		html.is-win-shell .search-footer {
			margin-top: 14px;
		}

		html.is-win-shell .search-input-container {
			padding: 10px 16px;
			border-radius: 10px;
		}

		html.is-win-shell .search-options {
			flex: 1 1 auto;
			min-width: 300px;
			margin-bottom: 0;
			gap: 10px;
		}

		html.is-win-shell .option-btn {
			padding: 9px 0;
			font-size: 13px;
			border-radius: 9px;
		}

		html.is-win-shell .search-btn:not(.field-btn) {
			order: 3;
			flex: 0 0 auto;
			width: 150px;
			padding: 9px 0;
			font-size: 13.5px;
			border-radius: 9px;
			margin: 0;
		}

		html.is-win-shell .search-tips {
			order: 4;
			flex: 1 1 100%;
			margin: 0;
			padding: 0;
		}

		html.is-win-shell .data-status {
			padding: 14px 18px;
			margin-bottom: 14px;
			border-radius: 12px;
		}

		html.is-win-shell .data-status-main {
			margin-bottom: 10px;
		}

		/* 状态信息横排成标签流，不要一列拉到底 */
		html.is-win-shell .data-details {
			display: flex;
			flex-wrap: wrap;
			gap: 8px 10px;
			padding-top: 12px;
		}

		html.is-win-shell .data-detail-item {
			border-radius: 7px;
			padding: 3px 10px;
		}

		html.is-win-shell .update-section {
			margin: 0 auto 18px;
			text-align: right;
		}

		html.is-win-shell .update-btn {
			display: inline-block;
			width: auto;
			padding: 8px 18px;
			font-size: 12.5px;
			border-radius: 8px;
			margin: 0;
		}

		html.is-win-shell .result-section {
			padding: 18px 20px;
			border: 1px solid #e9edf3;
			border-radius: 14px;
			box-shadow: 0 2px 10px rgba(28, 34, 43, 0.04);
		}

		/* ── 深色主题 ─────────────────────────────────────────────── */
		html.is-win-shell .theme-ark .search-pane,
		html.is-win-shell .theme-liquidDark .search-pane {
			background: #1c2026;
			border: 1px solid rgba(255, 255, 255, 0.08);
		}

		html.is-win-shell .theme-ark .pane-title,
		html.is-win-shell .theme-liquidDark .pane-title {
			color: #e6e8eb;
		}

		html.is-win-shell .theme-ark .pane-sub,
		html.is-win-shell .theme-liquidDark .pane-sub,
		html.is-win-shell .theme-ark .pane-state-text,
		html.is-win-shell .theme-liquidDark .pane-state-text,
		html.is-win-shell .theme-ark .toolbar-hint,
		html.is-win-shell .theme-liquidDark .toolbar-hint {
			color: #8b939d;
		}

		html.is-win-shell .theme-ark .pane-body .result-item,
		html.is-win-shell .theme-liquidDark .pane-body .result-item {
			border-bottom-color: rgba(255, 255, 255, 0.06);
		}

		html.is-win-shell .theme-ark .search-input-container,
		html.is-win-shell .theme-liquidDark .search-input-container {
			background: #242931;
		}

		html.is-win-shell .theme-ark .search-input,
		html.is-win-shell .theme-liquidDark .search-input {
			color: #e6e8eb;
		}

		html.is-win-shell .theme-ark .search-field-label,
		html.is-win-shell .theme-liquidDark .search-field-label {
			color: #e6e8eb;
		}

		html.is-win-shell .theme-ark .search-field-hint,
		html.is-win-shell .theme-liquidDark .search-field-hint,
		html.is-win-shell .theme-ark .search-prefix,
		html.is-win-shell .theme-liquidDark .search-prefix {
			color: #8b939d;
		}

		html.is-win-shell .theme-ark .search-field.active .search-field-label,
		html.is-win-shell .theme-liquidDark .search-field.active .search-field-label {
			color: #4da3ff;
		}

		html.is-win-shell .theme-ark .search-field .search-input-container,
		html.is-win-shell .theme-liquidDark .search-field .search-input-container,
		html.is-win-shell .theme-ark .pane-search .search-input-container,
		html.is-win-shell .theme-liquidDark .pane-search .search-input-container {
			background: #242931;
		}

		html.is-win-shell .theme-ark .option-btn,
		html.is-win-shell .theme-liquidDark .option-btn {
			background: #242931;
			color: #b9c0c9;
		}

		html.is-win-shell .theme-ark .option-btn.active,
		html.is-win-shell .theme-liquidDark .option-btn.active {
			background: #0a84ff;
			color: #ffffff;
		}
	}
	/* ========== 建议面板 · 主题适配 ==========
	   放在样式表最后：主题段的旧规则（border-bottom 之类）不该再影响新面板，
	   同特异性下后出现的胜出。 */
	.container.theme-ark .suggestions-dropdown,
	.container.theme-liquidDark .suggestions-dropdown {
		background-color: rgba(38, 43, 50, 0.98);
		border-color: rgba(255, 255, 255, 0.10);
		box-shadow: 0 16rpx 48rpx rgba(0, 0, 0, 0.52), 0 2rpx 8rpx rgba(0, 0, 0, 0.32);
	}
	.container.theme-ark .suggestion-item::after,
	.container.theme-liquidDark .suggestion-item::after {
		background-color: rgba(255, 255, 255, 0.10);
	}
	.container.theme-ark .suggestion-item:active,
	.container.theme-liquidDark .suggestion-item:active {
		background-color: rgba(255, 255, 255, 0.07);
	}
	.container.theme-ark .suggestion-name,
	.container.theme-liquidDark .suggestion-name {
		color: #e6e8eb;
	}
	.container.theme-ark .suggestion-type,
	.container.theme-liquidDark .suggestion-type {
		color: #8b939d;
	}
	.container.theme-ark .suggestions-footer,
	.container.theme-liquidDark .suggestions-footer {
		background-color: rgba(255, 255, 255, 0.04);
		border-top-color: rgba(255, 255, 255, 0.08);
	}
	.container.theme-ark .suggestions-footer-text,
	.container.theme-liquidDark .suggestions-footer-text,
	.container.theme-ark .load-more-text,
	.container.theme-liquidDark .load-more-text {
		color: #5fb6ef;
	}
	.container.theme-ark .load-more:active,
	.container.theme-liquidDark .load-more:active {
		background-color: rgba(255, 255, 255, 0.07);
	}

	.container.theme-jieyuan .suggestions-dropdown {
		background-color: rgba(255, 252, 246, 0.98);
		border-color: rgba(226, 88, 132, 0.18);
		box-shadow: 0 16rpx 48rpx rgba(226, 88, 132, 0.16), 0 2rpx 8rpx rgba(120, 60, 80, 0.08);
	}
	.container.theme-jieyuan .suggestion-item::after {
		background-color: rgba(226, 88, 132, 0.12);
	}
	.container.theme-jieyuan .suggestions-footer {
		background-color: rgba(226, 88, 132, 0.05);
		border-top-color: rgba(226, 88, 132, 0.12);
	}
	.container.theme-jieyuan .suggestions-footer-text,
	.container.theme-jieyuan .load-more-text {
		color: #e25884;
	}

	/* 干员格子里「通行证卡面 ›」入口：只跳单张预览，不参与收藏/套盒跳转 */
	.char-card-link {
		display: inline-flex;
		margin-top: 4rpx;
	}
	.char-card-link-t {
		font-size: 19rpx;
		line-height: 1.5;
		color: #4a7fae;
		background: rgba(74, 127, 174, 0.10);
		padding: 2rpx 8rpx;
		border-radius: 4rpx;
	}

	/* 干员结果里的通行证卡面入口 */
	.char-passport-bar { margin-top: 16rpx; }
	.char-passport-btn {
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 14rpx 20rpx;
		border-radius: 12rpx;
		background: linear-gradient(135deg, rgba(64, 158, 255, 0.12), rgba(64, 158, 255, 0.06));
		border: 1rpx solid rgba(64, 158, 255, 0.28);
	}
	.char-passport-t { font-size: 26rpx; font-weight: 600; color: #3d8fe6; }
	/* 盒号详情弹窗：同一干员多盒号左右切换 */
	.box-detail-header-right { display: flex; align-items: center; gap: 12rpx; flex-shrink: 0; }
	.bd-nav { display: flex; align-items: center; gap: 8rpx; }
	.bd-nav-btn {
		width: 44rpx; height: 44rpx; line-height: 40rpx; text-align: center;
		font-size: 34rpx; color: #409EFF; border-radius: 10rpx;
		background: rgba(64, 158, 255, 0.10);
	}
	.bd-nav-btn.off { color: #c0c4cc; background: rgba(0, 0, 0, 0.04); }
	.bd-nav-pos { font-size: 22rpx; color: #909399; min-width: 48rpx; text-align: center; }
	/* 主筛选区：我的收藏快捷筛选（移出高级筛选弹窗） */
	.search-fav-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 12rpx;
		margin-bottom: 18rpx;
	}
	.fav-quick-title { font-size: 24rpx; color: #666; }
	.fav-quick-chip {
		display: inline-flex;
		align-items: center;
		gap: 8rpx;
		padding: 10rpx 16rpx;
		border-radius: 10rpx;
		background-color: #f5f7fa;
		border: 1rpx solid #e4e7ed;
	}
	.fav-quick-chip.on {
		background-color: rgba(64, 158, 255, 0.10);
		border-color: rgba(64, 158, 255, 0.45);
	}
	.fav-quick-check { font-size: 24rpx; color: #909399; font-weight: 700; }
	.fav-quick-chip.on .fav-quick-check { color: #409EFF; }
	.fav-quick-label { font-size: 24rpx; color: #303133; }
	/* 最近查询记录（本地 7 天） */
	.search-history-row {
		display: flex;
		align-items: center;
		gap: 10rpx;
		margin-bottom: 18rpx;
	}
	.search-history-title { font-size: 24rpx; color: #666; flex-shrink: 0; }
	.search-history-scroll { flex: 1; min-width: 0; white-space: nowrap; }
	.search-history-chips { display: inline-flex; align-items: center; gap: 10rpx; }
	.search-history-chip {
		display: inline-flex;
		align-items: center;
		gap: 6rpx;
		padding: 8rpx 14rpx;
		border-radius: 10rpx;
		background-color: #f5f7fa;
		border: 1rpx solid #e4e7ed;
	}
	.search-history-type { font-size: 20rpx; color: #409EFF; }
	.search-history-q { font-size: 24rpx; color: #303133; }
	.search-history-clear { font-size: 24rpx; color: #909399; flex-shrink: 0; padding: 6rpx 4rpx; }
	/* 干员查询卡片：收藏按钮放在干员名字一行靠右 */
	.character-name-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12rpx;
		margin-bottom: 8rpx;
	}
	.character-name-row .character-name-main {
		flex: 1;
		min-width: 0;
		margin-bottom: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.character-info-main { min-width: 0; }
	.character-name-actions {
		display: flex;
		align-items: center;
		gap: 8rpx;
		flex-shrink: 0;
	}
	.character-name-row .char-passport-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		padding: 6rpx 14rpx;
		border-radius: 20rpx;
		white-space: nowrap;
	}
	.character-name-row .char-passport-t {
		font-size: 22rpx;
		line-height: 1.4;
		font-weight: 600;
	}
	/* 卡片头部：整盒收藏按钮（在盒类型标签左侧） */
	.box-card-header-right {
		display: flex;
		align-items: center;
		gap: 12rpx;
		flex-shrink: 0;
	}
	.box-fav-btn,
	.char-fav-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		padding: 6rpx 16rpx;
		border-radius: 20rpx;
		font-size: 22rpx;
		line-height: 1.4;
		color: #606266;
		background-color: #f5f7fa;
		border: 1rpx solid #e4e7ed;
		white-space: nowrap;
	}
	.box-fav-btn.favorited,
	.char-fav-btn.favorited {
		color: #fff;
		background-color: #E6A23C;
		border-color: #E6A23C;
	}
	.box-fix-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		padding: 6rpx 16rpx;
		border-radius: 20rpx;
		font-size: 22rpx;
		line-height: 1.4;
		color: #529b2e;
		background-color: #f0f9eb;
		border: 1rpx solid #c2e7b0;
		white-space: nowrap;
	}
	.container.theme-ark .box-fix-btn,
	.container.theme-liquidDark .box-fix-btn {
		background-color: rgba(103, 194, 58, 0.14);
		border-color: rgba(103, 194, 58, 0.35);
		color: #8fd46b;
	}
	.container.theme-ark .box-fav-btn,
	.container.theme-liquidDark .box-fav-btn,
	.container.theme-ark .char-fav-btn,
	.container.theme-liquidDark .char-fav-btn {
		background-color: rgba(255, 255, 255, 0.08);
		border-color: rgba(255, 255, 255, 0.16);
		color: #c7cdd5;
	}
	.container.theme-ark .box-fav-btn.favorited,
	.container.theme-liquidDark .box-fav-btn.favorited,
	.container.theme-ark .char-fav-btn.favorited,
	.container.theme-liquidDark .char-fav-btn.favorited {
		background-color: #E6A23C;
		border-color: #E6A23C;
		color: #fff;
	}
	/* 盒号标题旁「本盒卡面」入口（Search 结果卡 / 盒详情弹窗共用） */
	.box-card-header-left,
	.box-detail-header-left {
		flex-wrap: wrap;
	}
	.box-face-btn {
		display: inline-flex;
		align-items: center;
		gap: 6rpx;
		padding: 6rpx 16rpx;
		border-radius: 20rpx;
		font-size: 22rpx;
		line-height: 1.4;
		color: #409EFF;
		background-color: #ecf5ff;
		border: 1rpx solid #b3d8ff;
		white-space: nowrap;
	}
	.box-face-icon {
		width: 18rpx;
		height: 24rpx;
		border: 2rpx solid currentColor;
		border-radius: 4rpx;
		box-sizing: border-box;
		position: relative;
		flex-shrink: 0;
	}
	.box-face-icon::after {
		content: '';
		position: absolute;
		left: 3rpx;
		right: 3rpx;
		top: 6rpx;
		height: 2rpx;
		background: currentColor;
		box-shadow: 0 5rpx 0 currentColor;
	}
	.box-face-btn-t { color: inherit; }
	.container.theme-ark .box-face-btn,
	.container.theme-liquidDark .box-face-btn {
		background-color: rgba(64, 158, 255, 0.16);
		border-color: rgba(64, 158, 255, 0.4);
		color: #8cc4ff;
	}
</style>
