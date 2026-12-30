<template>

		<view class="container" :class="'theme-' + themeMode">
		<!-- 头部信息 -->
		<view class="header">
			<text class="page-title">数据反馈</text>
			<view class="my-tickets-entry" @tap="openMyTickets">
				<text class="my-tickets-entry-t">我的反馈工单</text>
				<text class="my-tickets-entry-arrow">›</text>
			</view>
		</view>

		<!-- #ifndef MP-TOUTIAO -->
		<!-- 推荐：有能力的博士可直接提 PR -->
		<view class="pr-notice">
			<view class="pr-notice-main">
				<text class="pr-notice-title">推荐有能力的博士直接提 PR</text>
				<text class="pr-notice-desc">可直接前往 GitHub 仓库提交 Pull Request，最快受理、最优先处理；有效 PR 会出现在「关于我们」的开源贡献名单内。</text>
			</view>
			<view class="pr-notice-btn" @tap="copyDataRepoLink">
				<text class="pr-notice-btn-t">{{ copiedRepo ? '已复制仓库链接' : '点我复制数据仓库链接' }}</text>
			</view>
		</view>

		<!-- #endif -->
		<!-- 当前盒子：确认改的是哪一盒，并把「现在是什么样」摆在眼前 -->
		<view class="box-card" v-if="boxId">
			<view class="box-card-top">
				<text class="box-card-id">盒号 {{ boxId }}</text>
				<text class="box-card-tag" v-if="dataLoaded">已载入当前数据</text>
				<text class="box-card-tag warn" v-else>未载入，可手动填写</text>
			</view>
			<text class="box-card-meta" v-if="boxMeta">{{ boxMeta }}</text>
			<text class="box-card-tip">只需勾选要更正的那几项，没勾的不用管</text>
		</view>
		<view class="box-card" v-else>
			<text class="box-card-tip">{{ typeIndex === 2 ? '还没带盒号。不知道是哪一盒也没关系，把条码和照片填上就行' : '没有带盒号进来，请在下方先填写盒号' }}</text>
		</view>

		<!-- 反馈说明 -->
		<view class="notice-section">
			<view class="notice-icon"><ak-icon name="megaphone" size="44" /></view>
			<view class="notice-content">
				<text class="notice-title">反馈须知</text>
				<text class="notice-text">• 请确保反馈内容真实准确</text>
				<text class="notice-text">• 反馈将在管理员审核后发布</text>
				<text class="notice-text">• 请勾选需要修改的字段并填写正确数据</text>
			</view>
		</view>

		<!-- 反馈表单 -->
		<view class="form-section">
			<text class="section-title">反馈信息</text>
			
			<!-- 盒号：条码问题允许不知道，只填盒子名称也能交 -->
			<view class="form-item">
				<text class="form-label" :class="typeIndex === 2 ? '' : 'required'">盒号</text>
				<input class="form-input" v-model="feedbackForm.boxId" :placeholder="typeIndex === 2 ? '不知道可以留空，盒子名称填在下面' : '请输入盒号，如 1.0'" :disabled="!!boxId"/>
			</view>

			<!-- 反馈类型 -->
			<view class="form-item">
				<text class="form-label required">反馈类型</text>
				<picker class="form-picker" @change="onTypeChange" :value="typeIndex" :range="feedbackTypes">
					<view class="picker-text">{{ feedbackTypes[typeIndex] }}</view>
				</picker>
			</view>

			<!-- 数据修改区域 -->
			<view class="modify-section" v-if="typeIndex === 0">
				<text class="subsection-title">需要更正哪几项？</text>

				<view class="field-modify-item" :class="{ 'is-active': fieldOn.barcode }" @click="toggleField('barcode')">
					<view class="field-header">
						<view class="field-check" :class="{ 'on': fieldOn.barcode }"><ak-icon v-if="fieldOn.barcode" name="check" size="24" tone="white" /></view>
						<text class="field-label">条码</text>
						<text class="field-cur">当前 {{ originData.barcodes || '暂无条码' }}</text>
					</view>
					<view class="bc-row">
						<input class="field-input bc-input" @click.stop v-model="fieldData.barcode" placeholder="补充新条码，多个用逗号隔开（原有条码不会被覆盖）" :disabled="!fieldOn.barcode"/>
					<!-- #ifndef H5 -->
					<view class="bc-scan" @click.stop="scanBarcode('field')">
						<view class="scan-frame">
							<view class="corner tl"></view><view class="corner tr"></view>
							<view class="corner bl"></view><view class="corner br"></view>
							<view class="scan-line"></view>
						</view>
						<text class="bc-scan-text">扫描</text>
					</view>
					<!-- #endif -->
					</view>
				</view>

				<view class="field-modify-item" :class="{ 'is-active': fieldOn.release_date }" @click="toggleField('release_date')">
					<view class="field-header">
						<view class="field-check" :class="{ 'on': fieldOn.release_date }"><ak-icon v-if="fieldOn.release_date" name="check" size="24" tone="white" /></view>
						<text class="field-label">发售日期</text>
						<text class="field-cur">当前 {{ originData.release_date || '暂无记录' }}</text>
					</view>
					<input class="field-input" @click.stop v-model="fieldData.release_date" placeholder="填更正后的日期，如 2022/10/25" :disabled="!fieldOn.release_date"/>
				</view>

				<view class="field-modify-item" :class="{ 'is-active': fieldOn.retail_price }" @click="toggleField('retail_price')">
					<view class="field-header">
						<view class="field-check" :class="{ 'on': fieldOn.retail_price }"><ak-icon v-if="fieldOn.retail_price" name="check" size="24" tone="white" /></view>
						<text class="field-label">零售价格</text>
						<text class="field-cur">当前 {{ originData.retail_price || '暂无记录' }}</text>
					</view>
					<input class="field-input" @click.stop v-model="fieldData.retail_price" placeholder="填更正后的价格，如 99元" :disabled="!fieldOn.retail_price"/>
				</view>

				<view class="field-modify-item" :class="{ 'is-active': fieldOn.size_material }" @click="toggleField('size_material')">
					<view class="field-header">
						<view class="field-check" :class="{ 'on': fieldOn.size_material }"><ak-icon v-if="fieldOn.size_material" name="check" size="24" tone="white" /></view>
						<text class="field-label">尺寸、材质</text>
						<text class="field-cur">当前 {{ originData.size_material || '暂无记录' }}</text>
					</view>
					<input class="field-input" @click.stop v-model="fieldData.size_material" placeholder="填更正后的值，如 W90*D30*H140mm，PVC" :disabled="!fieldOn.size_material"/>
				</view>

				<view class="field-modify-item" :class="{ 'is-active': fieldOn.type }" @click="toggleField('type')">
					<view class="field-header">
						<view class="field-check" :class="{ 'on': fieldOn.type }"><ak-icon v-if="fieldOn.type" name="check" size="24" tone="white" /></view>
						<text class="field-label">类型</text>
						<text class="field-cur">当前 {{ originData.type || '暂无记录' }}</text>
					</view>
					<picker class="field-picker" @click.stop="noop" @change="onTypeFieldChange" :value="typeFieldIndex" :range="typeOptions" :disabled="!fieldOn.type">
						<view class="picker-text">{{ fieldOn.type ? typeOptions[typeFieldIndex] : '勾选后选择新的类型' }}</view>
					</picker>
				</view>

				<view class="field-modify-item" :class="{ 'is-active': fieldOn.replicate }" @click="toggleField('replicate')">
					<view class="field-header">
						<view class="field-check" :class="{ 'on': fieldOn.replicate }"><ak-icon v-if="fieldOn.replicate" name="check" size="24" tone="white" /></view>
						<text class="field-label">复刻状态</text>
						<text class="field-cur">当前 {{ originData.replicate || '暂无记录' }}</text>
					</view>
					<picker class="field-picker" @click.stop="noop" @change="onReplicateChange" :value="replicateIndex" :range="replicateOptions" :disabled="!fieldOn.replicate">
						<view class="picker-text">{{ fieldOn.replicate ? replicateOptions[replicateIndex] : '勾选后选择新的状态' }}</view>
					</picker>
				</view>

				<view class="field-modify-item" :class="{ 'is-active': fieldOn.replicate_date }" @click="toggleField('replicate_date')">
					<view class="field-header">
						<view class="field-check" :class="{ 'on': fieldOn.replicate_date }"><ak-icon v-if="fieldOn.replicate_date" name="check" size="24" tone="white" /></view>
						<text class="field-label">复刻时间</text>
						<text class="field-cur">当前 {{ originData.replicate_date || '暂无记录' }}</text>
					</view>
					<input class="field-input" @click.stop v-model="fieldData.replicate_date" placeholder="填更正后的日期，如 2026/5/29" :disabled="!fieldOn.replicate_date"/>
				</view>
			</view>


			<!-- 条码问题：扫码查不到 / 扫出来是别的盒子 -->
			<view class="modify-section" v-if="typeIndex === 2">
				<text class="subsection-title">是哪种情况？</text>
				<view class="bc-type-row">
					<view
						class="bc-type"
						:class="{ 'on': barcodeTypeIndex === 0 }"
						@click="barcodeTypeIndex = 0"
					>
						<text class="bc-type-name">扫码查不到</text>
						<text class="bc-type-sub">条码还没收录</text>
					</view>
					<view
						class="bc-type"
						:class="{ 'on': barcodeTypeIndex === 1 }"
						@click="barcodeTypeIndex = 1"
					>
						<text class="bc-type-name">扫出来是别的盒子</text>
						<text class="bc-type-sub">条码对应错了</text>
					</view>
				</view>

				<view class="form-item">
					<text class="form-label required">条码</text>
					<view class="bc-row">
						<input class="form-input bc-input" v-model="barcodeForm.code" placeholder="扫描或手输背面条码，如 6977427182050"/>
					<!-- #ifndef H5 -->
					<view class="bc-scan" @click.stop="scanBarcode('code')">
						<view class="scan-frame">
							<view class="corner tl"></view><view class="corner tr"></view>
							<view class="corner bl"></view><view class="corner br"></view>
							<view class="scan-line"></view>
						</view>
						<text class="bc-scan-text">扫描</text>
					</view>
					<!-- #endif -->
					</view>
				</view>

				<view class="form-item">
					<text class="form-label">{{ barcodeTypeIndex === 0 ? '盒号 / 盒子名称（知道就填）' : '正确的是哪一盒？' }}</text>
					<input class="form-input" v-model="barcodeForm.boxName" placeholder="如 44.0、音律联觉礼盒。知道就填，方便直接补档"/>
				</view>

				<view class="form-item">
					<text class="form-label">补充说明（可选）</text>
					<textarea class="form-textarea" v-model="barcodeForm.note" placeholder="例如：扫出来是 33.0，实际是 34.0 的盒子" :maxlength="200"/>
				</view>

				<text class="form-hint">扫不到又不知道盒号？只填条码 + 照片也能提交，作者会人工比对。</text>
			</view>

			<!-- 数据缺失 / 新增数据：把「缺的是哪一盒、哪个条码」问清楚 -->
			<view class="modify-section" v-if="typeIndex === 1 || typeIndex === 3">
				<text class="subsection-title">{{ typeIndex === 1 ? '缺的是什么？' : '要新增哪一盒？' }}</text>

				<view class="form-item">
					<text class="form-label">条码（有就填）</text>
					<view class="bc-row">
						<input class="form-input bc-input" v-model="barcodeForm.code" placeholder="扫描或手输背面条码，如 6977427182050"/>
					<!-- #ifndef H5 -->
					<view class="bc-scan" @click.stop="scanBarcode('code')">
						<view class="scan-frame">
							<view class="corner tl"></view><view class="corner tr"></view>
							<view class="corner bl"></view><view class="corner br"></view>
							<view class="scan-line"></view>
						</view>
						<text class="bc-scan-text">扫描</text>
					</view>
					<!-- #endif -->
					</view>
				</view>

				<view class="form-item">
					<text class="form-label">盒子名称 / 其他信息（可选）</text>
					<input class="form-input" v-model="barcodeForm.boxName" placeholder="如 音律联觉礼盒、2024 嘉年华场贩"/>
				</view>

				<text class="form-hint">盒号填在上方；条码和照片能帮作者直接补档，不用再来回问。</text>
			</view>

			<!-- 干员列表（市价反馈上方） -->
			<view class="form-item market-char-section" v-if="typeIndex === 0">
				<view class="section-title">干员列表</view>
				<view class="market-price-tip">点一下干员加入下方市价反馈（价格已带出当前值，直接改数字）</view>
				<view class="character-chips" v-if="boxCharacters && boxCharacters.length > 0">
					<view
						class="character-chip"
						v-for="char in boxCharacters"
						:key="char"
						:class="{ 'selected': !!priceData[char] }"
						@click="togglePriceChar(char)"
					>
						{{ char }}
					</view>
				</view>
				<view class="market-price-tip" v-else>当前盒子暂无干员数据</view>
			</view>

			<!-- 市价信息反馈 -->
			<view class="form-item character-price-section" v-if="typeIndex === 0">
				<view class="section-title">市价信息反馈</view>

				<!-- 手动新增干员 -->
				<view class="custom-char-row">
					<input class="custom-char-input" v-model="newCharInput" placeholder="输入干员名称"/>
					<view class="custom-char-add-btn" @click="addCustomChar">
						<text>+ 添加</text>
					</view>
				</view>

				<!-- 已选干员的市价填写区 -->
				<view class="price-input-area" v-if="selectedPriceChars.length > 0">
					<view class="price-char-item" v-for="char in selectedPriceChars" :key="char">
						<view class="price-char-header">
							<text class="price-char-name">{{ char }}</text>
							<text class="price-char-remove" @click="removePriceChar(char)">移除</text>
						</view>
						<view class="price-inputs-row">
							<view class="price-input-group">
								<text class="price-input-label">精一</text>
								<input class="price-input" type="number" v-model="priceData[char].ELITE1" :placeholder="'当前 ' + priceData[char].cur1"/>
							</view>
							<view class="price-input-group">
								<text class="price-input-label">精二</text>
								<input class="price-input" type="number" v-model="priceData[char].ELITE2" :placeholder="'当前 ' + priceData[char].cur2"/>
							</view>
						</view>
					</view>
				</view>
				<view class="market-price-tip" v-else>请从上方干员列表选择，或手动添加干员后填写价格</view>
			</view>

			<!-- 照片：条码照片 / 错误截图，腾讯问卷里最关键的附件 -->
			<view class="form-item photo-section">
				<view class="ref-head" @click="showPhotos = !showPhotos">
					<view class="ref-head-left">
						<text class="form-label">照片</text>
						<text class="ref-badge" v-if="photos.length">{{ photos.length }}</text>
					</view>
					<text class="ref-toggle">{{ showPhotos ? '收起' : (photos.length ? '继续添加' : '添加（条码问题建议拍）') }}</text>
				</view>
				<text class="form-hint" v-if="showPhotos">拍通行证背面的条码 + 商品信息，或小程序里的错误截图。最多 3 张，单张 3MB 内。</text>

				<view class="photo-grid" v-if="showPhotos">
					<view class="photo-item" v-for="(p, i) in photos" :key="i">
						<image class="photo-img" :src="p.local || p.url" mode="aspectFill" @tap="previewPhoto(i)"></image>
						<view class="photo-state" v-if="p.uploading">上传中</view>
						<view class="photo-state fail" v-else-if="!p.url" @tap="retryPhoto(i)">重试</view>
						<view class="photo-del" @tap="removePhoto(i)">×</view>
					</view>
					<view class="photo-add" v-if="photos.length < 3" @tap="choosePhoto">
						<text class="photo-add-icon">+</text>
						<text class="photo-add-text">拍照 / 相册</text>
					</view>
				</view>
			</view>

			<!-- 参考资料：默认收起，需要时再展开 -->
			<view class="form-item reference-section">
				<view class="ref-head" @click="showRefs = !showRefs">
					<view class="ref-head-left">
						<text class="form-label">参考资料</text>
						<text class="ref-badge" v-if="references.length">{{ references.length }}</text>
					</view>
					<text class="ref-toggle">{{ showRefs ? '收起' : (references.length ? '继续添加' : '添加（建议填）') }}</text>
				</view>
				<!-- #ifdef MP-TOUTIAO -->
				<text class="form-hint" v-if="showRefs">支持图片 / 文字 / 链接，最多 10 份。官方或公开渠道的记录都算。</text>
				<!-- #endif -->
				<!-- #ifndef MP-TOUTIAO -->
				<text class="form-hint" v-if="showRefs">支持图片 / 文字 / 链接，最多 10 份。官方渠道或千岛、淘宝等公开记录都算。</text>
				<!-- #endif -->
				<view class="form-warning ak-inline" v-if="showRefs"><ak-icon name="warning-on" size="26" /><text>没有参考资料的单子审核时更容易被拒</text></view>

				<view class="reference-list" v-if="showRefs">
					<view class="reference-item" v-for="(ref, index) in references" :key="index">
						<view class="reference-header">
							<text class="reference-type">{{ ref.typeText }}</text>
							<view class="reference-delete" @tap="removeReference(index)">×</view>
						</view>
						<image v-if="ref.type === 'image'" :src="ref.local || ref.content" mode="aspectFill" class="reference-image" @tap="previewReferenceImage(index)"></image>
						<text v-if="ref.type === 'image' && ref.uploading" class="reference-text">上传中…</text>
						<text v-if="ref.type === 'text'" class="reference-text">{{ ref.content }}</text>
						<text v-if="ref.type === 'link'" class="reference-link" @tap="openReferenceLink(ref.content)">{{ ref.content }}</text>
					</view>
				</view>
				
				<view class="add-reference-btn" @tap="showRefTypeSelector" v-if="references.length < 10">
					<text class="add-icon">+</text>
					<text class="add-text">添加参考资料</text>
				</view>
			</view>

			<!-- #ifdef MP-TOUTIAO -->
			<view class="reference-notice" v-if="showRefs">
				<text class="notice-text">* 仅支持：官方发布或公开渠道记录的数据、图片与文章信息</text>
			</view>
			<!-- #endif -->
			<!-- #ifndef MP-TOUTIAO -->
			<view class="reference-notice" v-if="showRefs">
				<text class="notice-text">* 仅支持：明日方舟官方淘宝旗舰店、明日方舟朝陇山官方微博/抖音/森空岛账号、明日方舟官方微博及千岛等第三方app记录的数据或者文章信息</text>
			</view>
			<!-- #endif -->

			<!-- 详细说明 -->
			<view class="form-item">
				<text class="form-label">详细说明（可选）</text>
				<textarea class="form-textarea" v-model="feedbackForm.description" placeholder="请详细描述问题或提供其他补充信息" :maxlength="500"/>
			</view>

			<!-- 用户名（必填）：审核端署名、回信都靠它；有效贡献满 3 次会自动上「关于我们」 -->
			<view class="form-item">
				<text class="form-label required">用户名</text>
				<view class="name-row">
					<input
						class="form-input name-input"
						v-model="feedbackForm.userName"
						:type="nameInputType"
						:focus="nameFocus"
						maxlength="24"
						placeholder="填个昵称，审核时好称呼你"
						@blur="saveUserNameCache"
					/>
					<!-- 微信端才有「用微信昵称」：其它端拿不到微信号里的昵称 -->
					<!-- #ifdef MP-WEIXIN -->
					<view class="name-fetch" @tap="fetchWxNickname">
						<text class="name-fetch-text">用微信昵称</text>
					</view>
					<!-- #endif -->
				</view>
				<!-- 点「选微信昵称」后不再弹挡表单的 toast，改成贴在输入框下面的提示条：
				     微信不允许程序读昵称，能一键填的入口就在键盘顶部那一行。 -->
				<!-- #ifndef MP-TOUTIAO -->
				<view class="name-tip" v-if="showNameTip">
					<text class="name-tip-text" v-if="nicknameReady">↓ 键盘上方点「微信昵称」，一下就能填进来</text>
					<!-- 后台隐私保护指引没声明「昵称」scope 时（errno:112），键盘上方那一行
					     根本不会出现 —— 说清原因，别让用户对着一块空键盘找。 -->
					<text class="name-tip-text" v-else>当前小程序未开通「微信昵称」读取，手动输入一次，下次自动填</text>
				</view>
				<!-- #endif -->
				<text class="form-hint name-hint">随反馈一起提交；有效贡献满 3 次会自动出现在「关于我们 → 玩家贡献」</text>
			</view>

			<!-- 联系方式 -->
			<view class="form-item">
				<text class="form-label">联系方式（可选）</text>
				<!-- #ifdef MP-TOUTIAO -->
				<input class="form-input" v-model="feedbackForm.contact" placeholder="邮箱或其他联系方式，便于我们联系您确认信息"/>
				<!-- #endif -->
				<!-- #ifndef MP-TOUTIAO -->
				<input class="form-input" v-model="feedbackForm.contact" placeholder="QQ/微信/邮箱，便于我们联系您确认信息"/>
				<!-- #endif -->
			</view>

			<!-- 隐私政策 -->
			<!-- 不要用原生 <checkbox>：小程序里它点一下会自己翻转内部 checked，
			     再叠一手 @click="togglePrivacyAgreement" 就是两次翻转 —— 表现成
			     「点了像没反应」「输入框回填 / 键盘收起时又自己勾上」。
			     这里改成纯 view 画的自定义选框，状态只由 privacyAgreed 决定。 -->
			<view class="privacy-section">
				<view class="privacy-check" :class="{ on: privacyAgreed }" @tap="togglePrivacyAgreement">
					<ak-icon class="privacy-tick" v-if="privacyAgreed" name="check" size="24" tone="white" />
				</view>
				<text class="privacy-text" @tap="togglePrivacyAgreement">我已阅读并同意</text>
				<text class="privacy-link" @tap="showPrivacyPolicy">《隐私政策》</text>
				<text class="privacy-note">提交会记录 IP 与设备信息，仅用于防刷与封禁恶意提交</text>
			</view>

			<!-- 公开署名：和上面的「隐私政策」是两个独立选择，默认不勾。
			     不勾也能正常提交，只是不会出现在「关于我们 → 玩家贡献」里。 -->
			<view class="credit-section">
				<!-- 只有「勾选框 + 标题」这一行可点。原来整块（含两行说明）都是热区，
				     键盘一弹页面往上滚，手指落下时人已经站在标题上，于是出现
				     「点输入框却把署名勾上 / 取消」的鬼现象。 -->
				<view class="credit-head" @tap="toggleAllowCredit">
					<view class="privacy-check" :class="{ on: allowCredit }">
						<ak-icon class="privacy-tick" v-if="allowCredit" name="check" size="24" tone="white" />
					</view>
					<text class="credit-title">同意公开署名（可选）</text>
				</view>
				<text class="credit-sub">勾选后，有效贡献满 3 次会把用户名展示在「关于我们 → 玩家贡献」；不勾选也能提交，仅用于审核回信。</text>
			</view>
		</view>

		<!-- 提交按钮 -->
		<view class="submit-section">
			<button class="submit-btn" :disabled="!isFormValid || submitting" @click="submitFeedback">
				{{ submitting ? '提交中...' : '提交反馈' }}
			</button>
			<text class="submit-hint">提交后进入作者审核队列，通过后会直接生成数据修改单</text>
		</view>

		<!-- 提交成功提示 -->
		<view class="success-modal" v-if="showSuccess">
			<view class="success-content">
				<view class="success-icon"><ak-icon name="check-circle-success" size="84" /></view>
				<text class="success-title">提交成功</text>
				<text class="success-text">感谢您的反馈，我们会尽快处理</text>
				<text class="success-tickets" @tap="openTicketsFromSuccess">查看我的反馈工单 ›</text>
				<button class="success-btn" @tap="closeSuccess">好的</button>
			</view>
		</view>

		<!-- 我的反馈工单：查看审核进展 / 撤回审核中的工单 -->
		<ak-feedback-tickets v-if="showMyTickets" :theme="themeMode" @close="showMyTickets = false" />

		<!-- 隐私政策模态框 -->
		<view class="modal-overlay" v-if="showPrivacyModal" @tap="closePrivacyPolicy">
			<view class="modal-content" @tap.stop>
				<text class="modal-title">隐私政策</text>
				<scroll-view class="modal-body" scroll-y>
					<!-- #ifdef MP-TOUTIAO -->
					<text class="modal-text">感谢您使用方舟通行证谷子查询工具。我们收集的信息仅用于审核反馈，不会分享给第三方。

1. 收集的信息：盒号、修改数据、参考资料、联系方式（选填），以及提交时的 IP 归属地与设备信息（用于防刷与封禁恶意提交）。

2. 信息的使用：审核反馈、改进数据质量、必要时联系您。

3. 用户名与公开署名：用户名必填，仅用于审核署名与回信；只有在反馈页勾选「同意公开署名」、且有效贡献满 3 次时，才会把用户名展示在「关于我们 → 玩家贡献」。不勾选不影响提交。

4. 联系方式：可留邮箱或其他联系方式，便于回信。

感谢您的信任！</text>
					<!-- #endif -->
					<!-- #ifndef MP-TOUTIAO -->
					<text class="modal-text">感谢您使用方舟通行证谷子查询工具。我们收集的信息仅用于审核反馈，不会分享给第三方。

1. 收集的信息：盒号、修改数据、参考资料、联系方式（选填），以及提交时的 IP 归属地与设备信息（用于防刷与封禁恶意提交）。

2. 信息的使用：审核反馈、改进数据质量、必要时联系您。

3. 用户名与公开署名：用户名必填，仅用于审核署名与回信；只有在反馈页勾选「同意公开署名」、且有效贡献满 3 次时，才会把用户名展示在「关于我们 → 玩家贡献」。不勾选不影响提交。

4. 联系方式：可留 QQ / 微信 / 邮箱，便于回信；也可通过 GitHub 仓库提交 Issue。

感谢您的信任！</text>
					<!-- #endif -->
				</scroll-view>
				<button class="modal-btn" @tap="closePrivacyPolicy">关闭</button>
			</view>
		</view>
		<!-- 首次提交告知（只弹一次）：5 秒后才允许勾选同意 -->
		<view class="notice-overlay" v-if="showNotice" @tap.stop @touchmove.stop.prevent>
			<view class="notice-card" @tap.stop>
				<view class="notice-head">
					<text class="notice-title">提交前，请先看这三条</text>
					<text class="notice-sub">这个入口只处理数据勘误与审查更新</text>
					<view class="notice-x" @tap="closeNotice"><ak-icon name="close" size="32" /></view>
				</view>
				<scroll-view class="notice-body" scroll-y>
					<view class="notice-item">
						<text class="notice-no">1</text>
						<view class="notice-tx">
							<text class="notice-h">这里只收「数据勘误 / 审查更新」</text>
							<text class="notice-p">盒号、发售日期、价格、条码、复刻记录写错或漏了，走这个入口。</text>
							<text class="notice-p">但闪退、卡顿、图片不显示、按钮点不动这类使用问题，请别填在这里——从「我的 → 关于我们 → 问题反馈」进入，或在右上角「…」里打开「方舟通行证谷子查询工具」资料页点「客服」。</text>
						</view>
					</view>
					<view class="notice-item">
						<text class="notice-no">2</text>
						<view class="notice-tx">
							<text class="notice-h">一般 48 小时内给回音</text>
							<text class="notice-p">通道正常受理时，修改不会超过 48 小时。</text>
							<!-- #ifdef MP-TOUTIAO -->
							<text class="notice-p">超过这个时间还没收到回复，也没看到受理通知，可以在「我的反馈工单」里查看审核进度。</text>
							<!-- #endif -->
							<!-- #ifndef MP-TOUTIAO -->
							<text class="notice-p">超过这个时间还没收到回复，也没看到受理通知，就到 QQ 频道催一下：</text>
							<view class="notice-copy" @tap="copyChannel">
								<text class="copy-label">QQ 频道</text>
								<text class="copy-val">pd46148437</text>
								<text class="copy-btn">{{ copied ? '已复制' : '点我复制' }}</text>
							</view>
							<!-- #endif -->
						</view>
					</view>
					<view class="notice-item">
						<text class="notice-no">3</text>
						<view class="notice-tx">
							<text class="notice-h">别灌水，真的会限制</text>
							<text class="notice-p">与数据无关的灌水、无意义内容请不要提交。</text>
							<text class="notice-p">多次提交这类内容，可能会被限制设备或 IP 继续使用。</text>
						</view>
					</view>
					<view class="notice-fade"></view>
				</scroll-view>
				<view class="notice-foot">
					<view class="notice-check" @tap="toggleNoticeAgree">
						<view class="nbox" :class="{ on: noticeAgree }"><ak-icon v-if="noticeAgree" name="check" size="22" tone="white" /></view>
						<text class="nlabel">我已阅读并知悉以上三条</text>
					</view>
					<button class="notice-btn" :class="{ ready: noticeAgree && noticeLeft === 0 }"
						:disabled="!noticeAgree || noticeLeft > 0" @tap="confirmNotice">
						{{ noticeLeft > 0 ? '请先阅读（' + noticeLeft + 's）' : (noticeAgree ? '同意并提交' : '勾选后继续') }}
					</button>
					<text class="notice-tip">本提示仅首次出现，勾选同意即代表你已了解</text>
				</view>
			</view>
		</view>
		<ak-music-bar />
	</view>
</template>

<script>
	import errorLog from "@/utils/errorLog.js";
import { openLink } from "@/utils/openLink.js";
import { getSdkVersion, sdkAtLeast, ensurePrivacyAuthorized, watchNicknameUnavailable } from "@/utils/mpNickname.js";
	import { peek, SELF_HOSTED_BASE } from "@/utils/boxDataSync.js";
	import { submitFeedback } from "@/utils/feedbackSubmit.js";
	import { validateNewBarcodes, validateBarcodeFormat } from "@/utils/barcodeRules.js";
	import { IS_DOUYIN } from "@/utils/platform.js";
	import { uploadFeedbackImage } from "@/utils/feedbackUpload.js";
	export default {
		data() {
			return {
				themeMode: 'simple',
				boxId: '',
				submitting: false,
				showSuccess: false,
				showMyTickets: false,
				// 首次提交告知弹窗
				showNotice: false,
				noticeAgree: false,
				noticeLeft: 5,
				noticeTimer: null,
				copied: false,
				copiedRepo: false,
				privacyAgreed: false,
				showPrivacyModal: false,
				typeIndex: 0,
				feedbackTypes: ['数据错误', '数据缺失', '条码问题', '新增数据', '其他问题', '卡面样式'],
				selectedFields: [],
				// 模板里不能调用 includes（小程序 WXML 不支持方法调用），勾选状态单独存一份
				fieldOn: {
					barcode: false,
					release_date: false,
					retail_price: false,
					size_material: false,
					type: false,
					replicate: false,
					replicate_date: false
				},
				boxCharacters: [],
				charPrice: {},    // 干员名 -> 当前市价 {ELITE1, ELITE2}
				charIndex: {},    // 干员名 -> Box_Id.json 里的字段名，如 character3
				originBarcodes: [],   // 当前盒子已有条码（数组），补条码时要在原数组上追加
				originData: {     // 当前数据：只展示，不参与提交
					barcodes: '',
					release_date: '',
					retail_price: '',
					size_material: '',
					type: '',
					replicate: '',
					replicate_date: ''
				},
				boxMeta: '',
				dataLoaded: false,
				showRefs: false,
				selectedPriceChars: [],
				priceData: {},
				newCharInput: '',  // 手动新增干员输入框
				fieldData: {
					barcode: '',
					release_date: '',
					retail_price: '',
					size_material: '',
					type: '',
					replicate: '',
					replicate_date: '',
					characters: ''
				},
				typeFieldIndex: 0,
				typeOptions: ['盲抽', '单领/赠品','其他'],
				replicateIndex: 0,
				replicateOptions: ['未复刻', '已复刻', '待定'],
				references: [],
				// 条码问题：扫码查不到 / 扫出来是别的盒子
				barcodeTypeIndex: 0,
				barcodeTypes: ['条码未收录（扫码查不到）', '条码对应错误（扫出来是别的盒子）'],
				barcodeForm: {
					code: '',
					boxName: '',
					note: ''
				},
				// 卡面样式反馈：从抽卡页带过来的干员名（只写进说明，不参与改数据）
				styleChar: '',
				// 照片：条码照片 / 错误截图，上传后是 raw 直链
				showPhotos: false,
				photos: [],
				feedbackForm: {
					boxId: '',
					description: '',
					contact: '',
					// 用户名（必填）。上次填过的写进 storage，下次进页面直接回填。
					userName: ''
				},
				// 微信端用 type="nickname"：键盘顶部会出现「微信昵称」快捷项，点一下即填
				nameInputType: 'text',
				nameFocus: false,
				showNameTip: false,     // 键盘顶部「微信昵称」提示条
				// 昵称能力是否可用：后台隐私协议声明了「昵称」scope 才为 true。
				// 首次点击时若被 errno:112 打回，这里会被钩子置为 false，提示条随之改文案。
				nicknameReady: true,
				nameTipTimer: null,
				tapBlockUntil: 0,       // 滚动/聚焦后的误触屏蔽截止时间
				// 是否同意把用户名公开到「关于我们 → 玩家贡献」（默认不同意，用户主动勾选）
				allowCredit: false
			}
		},
		
		computed: {
			isFormValid() {
				if (!this.privacyAgreed) return false;
				// 用户名必填：没有它既没法在审核端署名，也统计不了贡献次数
				if (!String(this.feedbackForm.userName || '').trim()) return false;
				// 图片还在传就别让他点提交（服务端还没拿到链接）
				if (this.photos.some((p) => p.uploading)) return false;
				if (this.references.some((r) => r.uploading)) return false;

				const type = this.feedbackTypes[this.typeIndex];
				// 条码问题：可以不知道盒号，但条码必须有
				if (type === '条码问题') {
					return !!String(this.barcodeForm.code || '').trim();
				}
				// 卡面样式问题：不需要盒号（抽卡页选到通用池里的干员时没有盒号），
				// 也不带 modifyData，纯人工看图判断
				if (type === '卡面样式') return true;

				if (!String(this.feedbackForm.boxId || '').trim()) return false;
				if (type !== '数据错误') return true;

				const hasPrice = this.selectedPriceChars.some((name) => {
					const p = this.priceData[name] || {};
					return String(p.ELITE1 == null ? '' : p.ELITE1).trim() || String(p.ELITE2 == null ? '' : p.ELITE2).trim();
				});
				if (!this.selectedFields.length && !hasPrice) return false;
				// 勾了就必须填，否则用户会以为已经改好了
				for (const field of this.selectedFields) {
					if (!String(this.fieldData[field] || '').trim()) return false;
				}
				return true;
			}
		},

		onLoad(options) {
			this.loadThemeSetting();
			// App 与小程序不会自动解开 url 里的中文参数：盒号不全列表里那些中文盒号
			// （如「嘉年华…」）传过来是 %E5%98%89… 的形态，不 decode 会原样显示在页面上。
			let rawBoxId = options.boxId || '';
			try {
				// 兼容双重编码：%2520 这种解一次还剩 % 的，再解一次
				rawBoxId = decodeURIComponent(String(rawBoxId));
				if (/%[0-9a-fA-F]{2}/.test(rawBoxId)) {
					rawBoxId = decodeURIComponent(rawBoxId);
				}
			} catch (e) {}
			this.boxId = rawBoxId;
			if (this.boxId) {
				this.feedbackForm.boxId = this.boxId;
				this.loadBoxData(this.boxId);
			}

			// 扫码查不到的入口会带 ?type=barcode&barcode=xxx 进来：
			// 类型直接切到「条码问题」，条码预填好，用户只补盒名和照片。
			if (options.type === 'barcode') {
				const i = this.feedbackTypes.indexOf('条码问题');
				if (i > -1) this.typeIndex = i;
			}
			if (options.barcode) {
				let bc = String(options.barcode);
				try { bc = decodeURIComponent(bc); } catch (e) {}
				this.barcodeForm.code = bc.trim();
			}

			// 抽卡页的「干员样式有误」入口会带 ?type=style&char=干员名 进来：
			// 类型切到「卡面样式」，干员名折进说明，服务端按人工处理（不清数据）。
			if (options.type === 'style') {
				const si = this.feedbackTypes.indexOf('卡面样式');
				if (si > -1) this.typeIndex = si;
				let ch = String(options.char || '');
				try { ch = decodeURIComponent(ch); } catch (e) {}
				if (!ch.trim()) {
					try { ch = uni.getStorageSync('feedbackCharName') || ''; } catch (e) {}
				}
				this.styleChar = String(ch || '').trim();
			}

			// 用户名：回填上次填过的；微信端切成 nickname 类型（键盘可一键选昵称）
			this.feedbackForm.userName = this.readUserNameCache();
			this.allowCredit = this.readAllowCreditCache();
			// #ifdef MP-WEIXIN
			this.nameInputType = 'nickname';
			// 组件内部调用 wx.showNicknameAccessory 失败时（errno:112 = 隐私协议没声明昵称
			// scope）不会触发任何 input 事件，只往 console.error 打一行。挂个钩子把这行
			// 捞出来，页面才知道「键盘上方不会出现微信昵称」并改提示，而不是让按钮看着像坏了。
			this._offNicknameWatch = watchNicknameUnavailable(() => {
				if (this.nicknameReady === false) return;
				this.nicknameReady = false;
				this.showNameTip = true;
				this.clearNameTipTimer();
				this.nameTipTimer = setTimeout(() => { this.showNameTip = false; }, 10000);
			});
			// #endif

			uni.setNavigationBarTitle({ title: this.styleChar ? '卡面样式反馈' : '数据反馈' });
		},
		
		// 键盘弹起会把页面顶上去，触摸结束那一刻手指下面的元素已经变了 ——
		// 原生 click 不认这个账，于是「点输入框」常常变成「点了勾选框」。
		// 这里在滚动期间给勾选类操作挂一个 260ms 的冷却窗，滚动停下后立刻恢复。
		onPageScroll() {
			this.tapBlockUntil = Date.now() + 260;
		},

		onUnload() {
			this.clearNoticeTimer();
			this.clearNameTipTimer();
			if (this._offNicknameWatch) { this._offNicknameWatch(); this._offNicknameWatch = null; }
		},

		methods: {
			logError(e, ctx) {
				try {
					errorLog.logError(e, ctx);
				} catch (logErr) {
					console.error('[logError] storage failed:', logErr);
				}
			},
			loadThemeSetting() {
				try {
					const themeMode = uni.getStorageSync('themeMode');
					if (themeMode && (themeMode === 'simple' || themeMode === 'ak' || themeMode === 'ark' || themeMode === 'dark' || themeMode === 'jieyuan' || themeMode === 'liquid' || themeMode === 'liquidDark')) {
						this.themeMode = themeMode;
					}
				} catch (e) {
					this.logError(e);
					console.error('加载主题设置失败:', e); 
				}
			},
			
			loadBoxData(boxId) {
				// 优先用「原始数据缓存」：里面留着 Box_Id.json 的原字段和市场价，
				// 比页面上清洗过的 arknightsData 更适合拿来展示「当前值」。
				let boxData = null;
				try {
					const raw = peek();
					if (Array.isArray(raw)) {
						boxData = raw.find((b) => String(b.Box_id || b.boxId || '') === String(boxId)) || null;
					}
				} catch (e) { this.logError(e); }

				if (!boxData) {
					try {
						let arknightData = uni.getStorageSync('arknightsData');
						if (!arknightData) {
							const dataString = uni.getStorageSync('arknightsDataString');
							if (dataString) arknightData = JSON.parse(dataString);
						}
						const list = Array.isArray(arknightData) ? arknightData : Object.values(arknightData || {});
						boxData = list.find((b) => String(b.Box_id || b.boxId || b.id || '') === String(boxId)) || null;
					} catch (e) { this.logError(e); }
				}

				if (boxData) this.prefillFormWithBoxData(boxData);
				else this.fetchBoxData(boxId);
			},

			// 本地没有这盒（新盒子 / 清过缓存）→ 直接问服务端要这一条
			fetchBoxData(boxId) {
				uni.request({
					url: SELF_HOSTED_BASE + '/api/box-data/records?ids=' + encodeURIComponent(boxId),
					method: 'GET',
					timeout: 20000,
					success: (res) => {
						let d = res.data;
						if (typeof d === 'string') { try { d = JSON.parse(d); } catch (e) { d = null; } }
						const list = (d && (d.records || d.data || d)) || [];
						if (!Array.isArray(list)) return;
						const hit = list.find((b) => String(b.Box_id || b.boxId || '') === String(boxId));
						if (hit) this.prefillFormWithBoxData(hit);
					},
					fail: () => {}
				});
			},

			prefillFormWithBoxData(boxData) {
				// 只把原值摆出来展示，不往输入框里塞：
				// 塞进去用户会以为「已经填好了」，反而漏改。
				// 条码可能在 barcode（单值）或 barcodes（数组）里，合并去重后展示
				const bcList = [];
				if (boxData.barcode) bcList.push(String(boxData.barcode));
				if (Array.isArray(boxData.barcodes)) {
					boxData.barcodes.forEach((b) => { if (b) bcList.push(String(b)); });
				}
				this.originBarcodes = bcList.filter((v, i, arr) => arr.indexOf(v) === i);
				this.originData = {
					barcodes: this.originBarcodes.join(' / '),
					release_date: boxData.release_date || '',
					retail_price: boxData.retail_price || '',
					size_material: [boxData.size, boxData.material].filter(Boolean).join('，'),
					type: this.typeTextOf(boxData.type),
					replicate: this.replicateTextOf(boxData.replicate),
					replicate_date: boxData.replicate_date || ''
				};
				if (boxData.type !== undefined) {
					this.typeFieldIndex = this.originData.type === '单领/赠品' ? 1 : (this.originData.type === '盲抽' ? 0 : 2);
				}
				if (boxData.replicate !== undefined) {
					this.replicateIndex = (boxData.replicate === true || boxData.replicate === 'true') ? 1 : 0;
				}

				const chars = [];
				const price = {};
				const index = {};
				for (let i = 1; i <= 20; i++) {
					const key = 'character' + i;
					const c = boxData[key];
					if (!c) continue;
					const name = typeof c === 'string' ? c : (c.name || '');
					if (!name) continue;
					chars.push(name);
					index[name] = key;
					if (c && c.market_price) price[name] = c.market_price;
				}
				if (Array.isArray(boxData.characters)) {
					boxData.characters.forEach((c) => {
						const name = typeof c === 'string' ? c : (c.name || '');
						if (name && chars.indexOf(name) === -1) {
							chars.push(name);
							if (c && c.market_price) price[name] = c.market_price;
						}
					});
				}
				this.boxCharacters = chars;
				this.charPrice = price;
				this.charIndex = index;

				const bits = [];
				if (this.originData.release_date) bits.push('发售 ' + this.originData.release_date);
				if (chars.length) bits.push(chars.length + ' 个干员');
				if (this.originData.replicate) bits.push(this.originData.replicate);
				this.boxMeta = bits.join(' · ');
				this.dataLoaded = true;
			},

			typeTextOf(v) {
				if (v === true || v === 'true') return '盲抽';
				if (v === false || v === 'false') return '单领/赠品';
				return v ? String(v) : '';
			},

			replicateTextOf(v) {
				if (v === true || v === 'true') return '已复刻';
				if (v === false || v === 'false') return '未复刻';
				return v ? String(v) : '';
			},

			onTypeChange(e) { this.typeIndex = e.detail.value; },
			
			toggleField(field) {
				const index = this.selectedFields.indexOf(field);
				const on = index === -1;
				if (on) this.selectedFields.push(field);
				else this.selectedFields.splice(index, 1);
				this.$set(this.fieldOn, field, on);
			},
			
			onTypeFieldChange(e) {
				this.typeFieldIndex = e.detail.value;
				this.fieldData.type = this.typeOptions[this.typeFieldIndex];
			},
			
			onReplicateChange(e) {
				this.replicateIndex = e.detail.value;
				this.fieldData.replicate = this.replicateOptions[this.replicateIndex];
			},
			
			togglePriceChar(char) {
				const idx = this.selectedPriceChars.indexOf(char);
				if (idx > -1) {
					this.selectedPriceChars.splice(idx, 1);
					delete this.priceData[char];
				} else {
					this.selectedPriceChars.push(char);
					// 预填当前价格：改数字比从空白开始填更省事
					const cur = this.charPrice[char] || {};
					this.$set(this.priceData, char, {
						ELITE1: cur.ELITE1 == null ? '' : String(cur.ELITE1),
						ELITE2: cur.ELITE2 == null ? '' : String(cur.ELITE2),
						cur1: cur.ELITE1 == null ? '—' : cur.ELITE1,
						cur2: cur.ELITE2 == null ? '—' : cur.ELITE2
					});
				}
			},

			removePriceChar(char) {
				const idx = this.selectedPriceChars.indexOf(char);
				if (idx > -1) {
					this.selectedPriceChars.splice(idx, 1);
					delete this.priceData[char];
				}
			},

			noop() {},

			addCustomChar() {
				const name = this.newCharInput.trim();
				if (!name) return;
				if (this.selectedPriceChars.indexOf(name) > -1) {
					uni.showToast({ title: '该干员已在列表中', icon: 'none' });
					return;
				}
				this.selectedPriceChars.push(name);
				this.$set(this.priceData, name, { ELITE1: '', ELITE2: '', cur1: '—', cur2: '—' });
				this.newCharInput = '';
			},


			// 照片：条码照片 / 错误截图。选完立刻传，拿到 raw 直链再随反馈提交。
			choosePhoto() {
				if (this.photos.length >= 3) return;
				// #ifdef MP-WEIXIN
				wx.requirePrivacyAuthorize({
					success: () => { this.pickPhoto(); },
					fail: () => { this.onPrivacyCancel(); }
				});
				// #endif
				// #ifndef MP-WEIXIN
				this.pickPhoto();
				// #endif
			},

			pickPhoto() {
				uni.chooseImage({
					count: Math.max(1, 3 - this.photos.length),
					sizeType: ['compressed'],
					sourceType: ['album', 'camera'],
					success: (res) => {
						(res.tempFilePaths || []).forEach((local) => {
							const item = { local: local, url: '', uploading: true };
							this.photos.push(item);
							uploadFeedbackImage(local).then((r) => {
								item.uploading = false;
								if (r.ok) item.url = r.url;
								else uni.showToast({ title: r.error || '图片上传失败', icon: 'none' });
							});
						});
					}
				});
			},

			retryPhoto(index) {
				const p = this.photos[index];
				if (!p || p.uploading || !p.local) return;
				p.uploading = true;
				uploadFeedbackImage(p.local).then((r) => {
					p.uploading = false;
					if (r.ok) p.url = r.url;
					else uni.showToast({ title: r.error || '图片上传失败', icon: 'none' });
				});
			},

			removePhoto(index) { this.photos.splice(index, 1); },

			previewPhoto(index) {
				const urls = this.photos.map((p) => p.local || p.url).filter(Boolean);
				if (!urls.length) return;
				uni.previewImage({ urls: urls, current: urls[index] || urls[0] });
			},

			showRefTypeSelector() {
				uni.showActionSheet({
					itemList: ['图片', '文字', '链接'],
					success: (res) => {
						const typeMap = ['image', 'text', 'link'];
						this.addReference(typeMap[res.tapIndex]);
					}
				});
			},
			
			addReference(type) {
				if (type === 'image') {
					// #ifdef MP-WEIXIN
					wx.requirePrivacyAuthorize({
						success: () => { this.chooseImageRef(); },
						fail: () => { this.onPrivacyCancel(); }
					});
					// #endif
					// #ifndef MP-WEIXIN
					this.chooseImageRef();
					// #endif
				} else if (type === 'text') {
					uni.showModal({
						title: '输入文字说明', editable: true, placeholderText: '请输入参考资料说明文字',
						success: (res) => {
							if (res.confirm && res.content) {
								this.references.push({ type: 'text', typeText: '文字', content: res.content });
							}
						}
					});
				} else if (type === 'link') {
					uni.showModal({
						title: '输入链接', editable: true, placeholderText: '请输入参考资料链接',
						success: (res) => {
							if (res.confirm && res.content) {
								this.references.push({ type: 'link', typeText: '链接', content: res.content });
							}
						}
					});
				}
			},
			
			chooseImageRef() {
				uni.chooseImage({
					count: 1, sizeType: ['compressed'], sourceType: ['album', 'camera'],
					success: (res) => {
						const local = res.tempFilePaths[0];
						// 先拿本地路径占位（上传中也能看），传完把 content 换成可访问的直链
						const item = { type: 'image', typeText: '图片', content: local, local: local, uploading: true };
						this.references.push(item);
						uploadFeedbackImage(local).then((r) => {
							item.uploading = false;
							if (r.ok) item.content = r.url;
							else uni.showToast({ title: r.error || '图片上传失败', icon: 'none' });
						});
					}
				});
			},

			onPrivacyConfirm() {
				this.showPrivacyModal = false;
				if (this.pendingRefType) {
					const t = this.pendingRefType;
					this.pendingRefType = '';
					if (t === 'image') this.chooseImageRef();
				}
			},

			onPrivacyCancel() {
				this.showPrivacyModal = false;
				this.pendingRefType = '';
				uni.showToast({ title: '需要同意隐私协议才能使用摄像头', icon: 'none' });
			},

			removeReference(index) { this.references.splice(index, 1); },
			
			previewReferenceImage(index) {
				const images = this.references.filter(ref => ref.type === 'image').map(ref => ref.local || ref.content);
				const current = this.references[index].local || this.references[index].content;
				if (images.length > 0) { uni.previewImage({ urls: images, current: current }); }
			},
			
			openReferenceLink(url) {
				// App / H5 直接唤起浏览器，小程序端复制
				openLink(url);
			},
			
			getRefTypeText(type) {
				const typeMap = { 'image': '图片', 'text': '文字', 'link': '链接' };
				return typeMap[type] || '未知';
			},
			
			/** 滚动/聚焦后的冷却窗内不认勾选，直接吞掉 */
			blockTap(ms) {
				this.tapBlockUntil = Date.now() + (ms || 700);
			},
			tapBlocked() {
				return Date.now() < (this.tapBlockUntil || 0);
			},
			togglePrivacyAgreement() {
				if (this.tapBlocked()) return;
				this.privacyAgreed = !this.privacyAgreed;
			},

			// ---- 用户名：缓存 + 微信昵称 ----
			readUserNameCache() {
				try {
					const v = uni.getStorageSync('feedbackUserName');
					return v ? String(v).slice(0, 24) : '';
				} catch (e) { return ''; }
			},

			readAllowCreditCache() {
				try {
					return uni.getStorageSync('feedbackAllowCredit') === true;
				} catch (e) { return false; }
			},

			toggleAllowCredit() {
				if (this.tapBlocked()) return;
				this.allowCredit = !this.allowCredit;
				try { uni.setStorageSync('feedbackAllowCredit', this.allowCredit); } catch (e) {}
			},

			saveUserNameCache() {
				const name = String(this.feedbackForm.userName || '').trim();
				if (!name) return;
				try { uni.setStorageSync('feedbackUserName', name); } catch (e) {}
			},

			focusNameInput() {
				this.nameFocus = false;
				this.$nextTick(() => { this.nameFocus = true; });
			},

			clearNameTipTimer() {
				if (this.nameTipTimer) {
					clearTimeout(this.nameTipTimer);
					this.nameTipTimer = null;
				}
			},

			/**
			 * 条码扫描：直接调相机，读到数字就回填到对应输入框。
			 * target = 'code'  → barcodeForm.code（条码问题 / 缺失数据）
			 * target = 'field' → fieldData.barcode（数据错误的「条码」更正项）
			 */
			scanBarcode(target) {
				// #ifdef H5
				uni.showToast({ title: '网页端不支持扫码，请手动输入', icon: 'none' });
				return;
				// #endif
				uni.scanCode({
					scanType: ['barCode', 'qrCode'],
					success: (res) => {
						const raw = String((res && (res.result || res.code)) || '');
						const code = raw.replace(/[^0-9Xx]/g, '');
						if (!code) {
							uni.showToast({ title: '没读到数字条码，换一次试试', icon: 'none' });
							return;
						}
						if (code.length < 8) {
							uni.showToast({ title: '条码位数不对，请重扫', icon: 'none' });
							return;
						}
						if (target === 'field') {
							this.fieldData.barcode = code;
						} else {
							this.barcodeForm.code = code;
						}
						uni.showToast({ title: '已填入 ' + code, icon: 'none', duration: 1800 });
					},
					fail: (err) => {
						const msg = String((err && err.errMsg) || '');
						// 用户自己取消不算错，别弹提示打扰
						if (/cancel/i.test(msg)) return;
						uni.showToast({ title: '调起相机失败，请手动输入', icon: 'none' });
					}
				});
			},

			/**
			 * 一键取微信昵称。
			 * 2022 年之后 wx.getUserProfile 返回的昵称做了匿名化（只会是「微信用户」），
			 * 所以真正可用的主路径是输入框 type="nickname"：聚焦后键盘顶部就有微信昵称
			 * 快捷项，点一下即填入。这里先试 getUserProfile，拿到真名直接填；拿不到就
			 * 聚焦输入框并提示，绝不把「微信用户」这种占位名写进用户名。
			 */
			async fetchWxNickname() {
				// #ifdef MP-WEIXIN
				const fill = (nick, tip) => {
					this.feedbackForm.userName = String(nick || '').slice(0, 24);
					this.showNameTip = false;
					this.clearNameTipTimer();
					this.saveUserNameCache();
					uni.showToast({ title: tip || '已填入微信昵称', icon: 'none' });
				};
				// 聚焦 type="nickname" 的输入框：键盘上方会多出「微信昵称」一项，点它即填。
				// 后台隐私协议没声明昵称 scope 时那一项不会出现（组件内部报 errno:112），
				// 所以这里同时挂提示条，并在钩子把 nicknameReady 置 false 后改文案。
				const openKeyboard = (toastTitle) => {
					this.nameInputType = 'nickname';
					this.focusNameInput();
					this.showNameTip = true;
					this.clearNameTipTimer();
					this.nameTipTimer = setTimeout(() => { this.showNameTip = false; }, 8000);
					if (toastTitle) uni.showToast({ title: toastTitle, icon: 'none' });
				};
				// ① 上次填过的昵称：老用户点一下就走，这才是真的「一键」
				if (!String(this.feedbackForm.userName || '').trim()) {
					const cached = this.readUserNameCache();
					if (cached) { fill(cached, '已填入上次的昵称'); return; }
				}
				// ② 已经确认不可用（被 errno:112 打回过一次）：别再让用户对着键盘找入口
				if (this.nicknameReady === false) {
					openKeyboard('请手动输入一次，下次自动填');
					return;
				}
				// ③ 先确保隐私协议已授权。没同意时微信不会把昵称交给小程序；
				//    这一步能救「协议没点同意」的人，救不了「后台没声明 scope」的人。
				const agreed = await ensurePrivacyAuthorized();
				if (!agreed) {
					uni.showToast({ title: '需先同意隐私保护指引', icon: 'none' });
					openKeyboard();
					return;
				}
				// ④ 基础库 ≥ 2.21.2 才有 input type="nickname"；更老的库退回 getUserProfile，
				//    但 2022 年后它只会回「微信用户」，拿到占位名仍然走键盘路径。
				const sdk = getSdkVersion();
				if (sdkAtLeast(sdk, '2.21.2') || typeof wx === 'undefined' || typeof wx.getUserProfile !== 'function') {
					openKeyboard('看键盘上方「微信昵称」，点一下即可');
					return;
				}
				wx.getUserProfile({
					desc: '用于反馈署名与审核回信',
					success: (res) => {
						const nick = String((res && res.userInfo && res.userInfo.nickName) || '').trim();
						// 匿名化之后只会拿到「微信用户」，这种占位名绝不写进用户名
						if (!nick || nick === '微信用户') { openKeyboard(); return; }
						fill(nick);
					},
					fail: () => openKeyboard()
				});
				// #endif
				// #ifndef MP-WEIXIN
				uni.showToast({ title: '请直接输入用户名', icon: 'none' });
				// #endif
			},
			showPrivacyPolicy() { this.showPrivacyModal = true; },
			closePrivacyPolicy() { this.showPrivacyModal = false; },
			
			/**
			 * 提交前条码硬校验：
			 * - 不符合条码规则（13 位数字 + EAN-13 校验位）→ 拦截
			 * - 数据仓里已经存在的条码 → 拦截（条码只允许新增）
			 * 「条码对应错误」的条码本来就已收录，只校验格式。
			 */
			async validateBarcodesBeforeSubmit(type) {
				const splitCodes = (v) => String(v || '').split(/[,，;；\s]+/).map((s) => s.trim()).filter(Boolean);
				if (type === '数据错误') {
					if (this.selectedFields.indexOf('barcode') === -1) return { ok: true };
					return await validateNewBarcodes(splitCodes(this.fieldData.barcode));
				}
				if (type === '条码问题') {
					const code = String(this.barcodeForm.code || '').trim();
					if (!code) return { ok: false, message: '请先填写条码' };
					if (this.barcodeTypeIndex === 1) return validateBarcodeFormat(code);
					return await validateNewBarcodes([code]);
				}
				if (type === '数据缺失' || type === '新增数据') {
					const code = String(this.barcodeForm.code || '').trim();
					if (!code) return { ok: true };
					return await validateNewBarcodes([code]);
				}
				return { ok: true };
			},

			async submitFeedback(force) {
				if (!this.isFormValid || this.submitting) return;
				// 首次提交先看告知；同意后带着 force=true 再回来
				if (force !== true && !this.hasAckedNotice()) {
					this.openNotice();
					return;
				}
				this.submitting = true;
				try {
					const type = this.feedbackTypes[this.typeIndex];
					// 条码不合规 / 数据仓已有重复条码：直接拦下，不生成工单
					const bcCheck = await this.validateBarcodesBeforeSubmit(type);
					if (bcCheck && !bcCheck.ok) {
						uni.showToast({ title: bcCheck.message || '条码不符合规则，无法提交', icon: 'none', duration: 3200 });
						return;
					}
					const modifyData = {};

					for (const field of this.selectedFields) {
						// 条码单独处理：拆成数组写 barcodes，字符串写 barcode
						if (field === 'barcode') continue;
						const v = String(this.fieldData[field] || '').trim();
						if (v) modifyData[field] = v;
					}

					if (this.selectedFields.indexOf('barcode') > -1) {
						const list = String(this.fieldData.barcode || '')
							.split(/[,，;；\s]+/)
							.map((s) => s.trim())
							.filter(Boolean);
						// 条码只增不改：只提交原来没有的新条码，服务端还会再并集兜底
						const origin = this.originBarcodes || [];
						const additions = [];
						list.forEach((c) => {
							if (origin.indexOf(c) === -1 && additions.indexOf(c) === -1) additions.push(c);
						});
						if (additions.length) {
							modifyData.barcodes = additions;
							if (!origin.length) modifyData.barcode = additions[0];
						}
					}

					// 市价反馈：盒内干员打成 characterN.market_price.*，审核通过能自动开 PR；
					// 盒里没有的干员定位不到，折进说明交人工处理。
					const extra = [];
					this.selectedPriceChars.forEach((name) => {
						const p = this.priceData[name] || {};
						const e1 = String(p.ELITE1 == null ? '' : p.ELITE1).trim();
						const e2 = String(p.ELITE2 == null ? '' : p.ELITE2).trim();
						if (!e1 && !e2) return;
						const key = this.charIndex[name];
						if (key) {
							if (e1) modifyData[key + '.market_price.ELITE1'] = Number(e1);
							if (e2) modifyData[key + '.market_price.ELITE2'] = Number(e2);
						} else {
							extra.push(name + ' 精一 ' + (e1 || '未填') + ' / 精二 ' + (e2 || '未填'));
						}
					});

					let description = String(this.feedbackForm.description || '').trim();
					if (extra.length) {
						description = (description ? description + '\n' : '') + '建议新增干员市价：' + extra.join('；');
					}

					let submitBoxId = String(this.feedbackForm.boxId || '').trim();

					// 条码问题：把「什么情况 / 条码 / 盒子 / 备注」结构化写进说明，
					// 扫码查不到且当前盒已载入时，顺手把条码补进 barcodes，审核后能直接开 PR。
					if (type === '条码问题') {
						const code = String(this.barcodeForm.code || '').trim();
						const boxName = String(this.barcodeForm.boxName || '').trim();
						const note = String(this.barcodeForm.note || '').trim();
						const lines = [this.barcodeTypes[this.barcodeTypeIndex], '条码：' + code];
						if (boxName) lines.push('盒子：' + boxName);
						if (note) lines.push('说明：' + note);

						// 盒名填的是 44.0 这种，就当盒号用（服务端允许条码类反馈无盒号）
						if (/^[0-9]+(\.[0-9]+)?$/.test(boxName)) submitBoxId = boxName;

						const sameBox = !boxName || boxName === this.boxId;
						if (this.barcodeTypeIndex === 0 && this.dataLoaded && this.boxId && sameBox) {
							const origin = this.originBarcodes || [];
							if (code && origin.indexOf(code) === -1) {
								modifyData.barcodes = [code];
								if (!origin.length) modifyData.barcode = code;
							}
						}
						description = lines.join('\n') + (description ? '\n' + description : '');
					} else if (type === '数据缺失' || type === '新增数据') {
						// 数据缺失/新增：条码是补档的关键，能对上盒号就直接写进 barcodes
						const code = String(this.barcodeForm.code || '').trim();
						const boxName = String(this.barcodeForm.boxName || '').trim();
						const lines = [];
						if (code) lines.push('条码：' + code);
						if (boxName) lines.push('盒子名称：' + boxName);
						if (code && this.dataLoaded && this.boxId) {
							const origin = this.originBarcodes || [];
							if (origin.indexOf(code) === -1) {
								modifyData.barcodes = [code];
								if (!origin.length) modifyData.barcode = code;
							}
						}
						if (lines.length) description = lines.join('\n') + (description ? '\n' + description : '');
					} else if (type === '卡面样式') {
						// 样式问题不带 modifyData：服务端看到空 modifyData 直接走人工，
						// 干员名 + 用户描述足够定位（卡面是本地按 Character_Style.json 渲染的）
						const head = this.styleChar ? '干员：' + this.styleChar : '';
						if (head) description = head + (description ? '\n' + description : '');
					}

					// 图片只交服务端能打开的直链；还没传完 / 传失败的不提交
					const images = this.photos.filter((p) => p.url).map((p) => p.url);
					const references = this.references
						.filter((r) => r.type !== 'image' || (r.content && !r.uploading))
						.map((r) => ({ type: r.type, typeText: r.typeText, content: r.content }));

					uni.showLoading({ title: '提交中...', mask: true });
					const r = await submitFeedback({
						boxId: submitBoxId,
						type: type,
						modifyData: modifyData,
						references: references,
						images: images,
						description: description,
						contact: String(this.feedbackForm.contact || '').trim(),
						// 服务端按这个字段聚合「有效贡献次数」，满 3 次自动上玩家贡献位
						userName: String(this.feedbackForm.userName || '').trim(),
						// 只有明确勾选「同意公开署名」的工单才会计入玩家贡献榜
						allowCredit: !!this.allowCredit,
						privacyAgreed: this.privacyAgreed
					});
					uni.hideLoading();

					if (!r.ok) {
						uni.showToast({ title: r.error || '提交失败，请稍后再试', icon: 'none' });
						return;
					}
					this.showSuccess = true;
				} catch (error) {
					uni.hideLoading();
					this.logError(error);
					console.error('提交反馈失败:', error);
					uni.showToast({ title: '提交失败，请重试', icon: 'none' });
				} finally {
					this.submitting = false;
				}
			},

			hasAckedNotice() {
				try {
					const v = uni.getStorageSync('feedbackNoticeAck');
					return v === 1 || v === '1' || v === true;
				} catch (e) { return false; }
			},

			openNotice() {
				this.showNotice = true;
				this.noticeAgree = false;
				this.copied = false;
				this.startNoticeCountdown();
			},

			closeNotice() {
				this.clearNoticeTimer();
				this.showNotice = false;
			},

			startNoticeCountdown() {
				this.clearNoticeTimer();
				this.noticeLeft = 5;
				this.noticeTimer = setInterval(() => {
					if (this.noticeLeft > 0) this.noticeLeft -= 1;
					if (this.noticeLeft <= 0) this.clearNoticeTimer();
				}, 1000);
			},

			clearNoticeTimer() {
				if (this.noticeTimer) {
					clearInterval(this.noticeTimer);
					this.noticeTimer = null;
				}
			},

			toggleNoticeAgree() {
				if (this.noticeLeft > 0) {
					uni.showToast({ title: '请先看完上面三条', icon: 'none' });
					return;
				}
				this.noticeAgree = !this.noticeAgree;
			},

			copyDataRepoLink() {
				if (IS_DOUYIN) return;
				const url = 'https://github.com/awadwd/arknights-authorization-data';
				uni.setClipboardData({
					data: url,
					success: () => {
						this.copiedRepo = true;
						uni.showToast({ title: '数据仓库链接已复制', icon: 'none' });
						setTimeout(() => { this.copiedRepo = false; }, 2500);
					},
					fail: () => {
						this.logError(new Error('clipboard denied'), 'copyDataRepoLink');
						uni.showToast({ title: '复制失败，请手动搜索仓库名', icon: 'none' });
					}
				});
			},

			copyChannel() {
				if (IS_DOUYIN) return;
				const done = () => {
					this.copied = true;
					setTimeout(() => { this.copied = false; }, 2500);
				};
				uni.setClipboardData({
					data: 'pd46148437',
					success: done,
					fail: () => {
						// 部分环境不给剪贴板权限，退化成让用户长按数字
						this.copied = true;
						uni.showToast({ title: '复制失败，请长按数字复制', icon: 'none' });
						this.logError(new Error('clipboard denied'), 'copyChannel');
					}
				});
			},

			confirmNotice() {
				if (!this.noticeAgree || this.noticeLeft > 0) return;
				this.clearNoticeTimer();
				this.showNotice = false;
				try { uni.setStorageSync('feedbackNoticeAck', 1); } catch (e) {}
				this.submitFeedback(true);
			},

			closeSuccess() {
				this.showSuccess = false;
				uni.navigateBack();
			},

			openMyTickets() {
				this.showMyTickets = true;
			},

			openTicketsFromSuccess() {
				this.showSuccess = false;
				this.showMyTickets = true;
			}
		}
	}
</script>

<style>
	.container { padding: 30rpx; min-height: 100vh; background-color: #f5f5f5; }
	.header { margin-bottom: 30rpx; display: flex; align-items: center; justify-content: space-between; }
	.page-title { font-size: 40rpx; font-weight: bold; color: #333; display: block; margin-bottom: 10rpx; }
	.header .page-title { margin-bottom: 0; }
	/* 头部右侧：我的反馈工单入口 */
	.my-tickets-entry { display: flex; align-items: center; flex-shrink: 0; margin-left: 16rpx; padding: 10rpx 22rpx; border-radius: 999rpx; background: #ffffff; border: 1rpx solid rgba(64, 158, 255, 0.35); }
	.my-tickets-entry-t { font-size: 24rpx; font-weight: 600; color: #409EFF; line-height: 1.4; }
	.my-tickets-entry-arrow { font-size: 28rpx; color: #409EFF; margin-left: 6rpx; line-height: 1; }
	.box-id { font-size: 28rpx; color: #409EFF; font-weight: 500; }
	.notice-section { display: flex; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); border-radius: 16rpx; padding: 30rpx; margin-bottom: 30rpx; box-shadow: 0 4rpx 20rpx rgba(102, 126, 234, 0.3); }
	.notice-icon { font-size: 48rpx; margin-right: 20rpx; }
	.notice-content { flex: 1; }
	.notice-title { font-size: 30rpx; font-weight: bold; color: #fff; display: block; margin-bottom: 10rpx; }
	.notice-text { font-size: 24rpx; color: rgba(255, 255, 255, 0.9); display: block; line-height: 1.6; }
	/* 液态玻璃主题：.notice-section 被主题统一成「纯色实底 + 无渐变」，
	   而这里的标题/正文是为紫色渐变准备的白字，白色底上会完全看不清。
	   页面级作用域，不影响到首页的公告栏。 */
	.theme-liquid .notice-section .notice-title,
	.theme-liquidDark .notice-section .notice-title {
		color: var(--ak-text-primary);
	}
	.theme-liquid .notice-section .notice-text,
	.theme-liquidDark .notice-section .notice-text {
		color: var(--ak-text-secondary);
	}
	/* 提示条上的图标底板：避免白底卡片上只剩一个悬空表情 */
	.theme-liquid .notice-section .notice-icon,
	.theme-liquidDark .notice-section .notice-icon {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 72rpx;
		height: 72rpx;
		border-radius: 50%;
		background-color: rgba(120, 140, 200, 0.12);
	}

	.form-section { background-color: #fff; border-radius: 16rpx; padding: 30rpx; box-shadow: 0 4rpx 20rpx rgba(0, 0, 0, 0.05); }
	.section-title { font-size: 32rpx; font-weight: bold; color: #333; display: block; margin-bottom: 30rpx; padding-bottom: 20rpx; border-bottom: 2rpx solid #f0f0f0; }
	.subsection-title { font-size: 28rpx; font-weight: bold; color: #409EFF; display: block; margin-bottom: 20rpx; }
	.form-item { margin-bottom: 30rpx; }
	.form-label { font-size: 28rpx; color: #333; font-weight: 500; display: block; margin-bottom: 15rpx; }
	.form-label.required::before { content: '* '; color: #f56c6c; margin-right: 8rpx; }
	.form-input { width: 100%; height: 80rpx; background-color: #f8f8f8; border: none; outline: none; border-radius: 10rpx; padding: 0 20rpx; font-size: 28rpx; color: #333; box-sizing: border-box; }
	.form-picker { width: 100%; height: 80rpx; background-color: #f8f8f8; border-radius: 10rpx; padding: 0 20rpx; display: flex; align-items: center; }
	.picker-text { font-size: 28rpx; color: #333; }
	.form-textarea { width: 100%; min-height: 150rpx; background-color: #f8f8f8; border-radius: 10rpx; padding: 20rpx; font-size: 28rpx; color: #333; box-sizing: border-box; }
	.modify-section { background-color: #f8fafc; border-radius: 12rpx; padding: 20rpx; margin-bottom: 30rpx; }
	.field-modify-item { margin-bottom: 25rpx; padding-bottom: 25rpx; border-bottom: 1rpx solid #e0e0e0; }
	.field-modify-item:last-child { border-bottom: none; margin-bottom: 0; padding-bottom: 0; }
	.field-header { display: flex; align-items: center; margin-bottom: 15rpx; }
	.field-label { font-size: 28rpx; color: #333; font-weight: 500; margin-left: 10rpx; }
	.field-input { width: 100%; height: 70rpx; background-color: #fff; border-radius: 8rpx; padding: 0 20rpx; font-size: 26rpx; color: #333; border: 1rpx solid #e0e0e0; box-sizing: border-box; }
	.field-input[disabled] { background-color: #f5f5f5; color: #999; border-color: #e8e8e8; }
	.field-picker { width: 100%; height: 70rpx; background-color: #fff; border-radius: 8rpx; padding: 0 20rpx; display: flex; align-items: center; border: 1rpx solid #e0e0e0; box-sizing: border-box; }
	.field-picker[disabled] { background-color: #f5f5f5; color: #999; border-color: #e8e8e8; }
	.field-textarea { width: 100%; min-height: 120rpx; background-color: #fff; border-radius: 8rpx; padding: 15rpx 20rpx; font-size: 26rpx; color: #333; border: 1rpx solid #e0e0e0; box-sizing: border-box; }
	.field-textarea[disabled] { background-color: #f5f5f5; color: #999; border-color: #e8e8e8; }
	.reference-section { background-color: #f8fafc; border-radius: 12rpx; padding: 20rpx; }
	.form-hint { font-size: 24rpx; color: #999; display: block; margin-bottom: 20rpx; }
	.reference-list { margin-bottom: 20rpx; }
	.reference-item { background-color: #fff; border-radius: 10rpx; padding: 20rpx; margin-bottom: 15rpx; border: 1rpx solid #e0e0e0; }
	.reference-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 15rpx; }
	.reference-type { font-size: 24rpx; color: #409EFF; font-weight: 500; padding: 4rpx 12rpx; background-color: #ecf5ff; border-radius: 6rpx; }
	.reference-delete { width: 40rpx; height: 40rpx; background-color: #f56c6c; color: #fff; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 28rpx; }
	.reference-image { width: 100%; height: 300rpx; border-radius: 8rpx; }
	.reference-text { font-size: 26rpx; color: #333; line-height: 1.6; display: block; padding: 10rpx 0; }
	.reference-link { font-size: 26rpx; color: #409EFF; display: block; padding: 10rpx 0; text-decoration: underline; }
	.add-reference-btn { display: flex; align-items: center; justify-content: center; padding: 20rpx; background-color: #ecf5ff; border: 2rpx dashed #409EFF; border-radius: 10rpx; color: #409EFF; }
	.add-icon { font-size: 36rpx; margin-right: 10rpx; font-weight: bold; }
	.add-text { font-size: 26rpx; font-weight: 500; }
	.reference-notice { background-color: #fef0f0; border-radius: 8rpx; padding: 15rpx 20rpx; margin-bottom: 30rpx; }
	.reference-notice .notice-text { font-size: 22rpx; color: #f56c6c; line-height: 1.6; }
	.modal-overlay { position: fixed; top: 0; left: 0; right: 0; bottom: 0; background-color: rgba(0, 0, 0, 0.5); display: flex; align-items: center; justify-content: center; z-index: 999; }
	.modal-content { width: 85%; max-height: 80%; background-color: #fff; border-radius: 20rpx; padding: 40rpx; display: flex; flex-direction: column; }
	.modal-title { font-size: 34rpx; font-weight: bold; color: #333; display: block; margin-bottom: 30rpx; text-align: center; }
	.modal-body { flex: 1; margin-bottom: 30rpx; max-height: 600rpx; }
	.modal-text { font-size: 26rpx; color: #333; line-height: 1.8; white-space: pre-wrap; }
	.modal-btn { width: 100%; height: 80rpx; background-color: #409EFF; color: #fff; font-size: 30rpx; border-radius: 40rpx; }
	.submit-section { margin-top: 40rpx; padding-top: 30rpx; border-top: 2rpx solid #f0f0f0; }
	.submit-btn { width: 100%; height: 88rpx; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: #fff; font-size: 32rpx; font-weight: bold; border-radius: 44rpx; display: flex; align-items: center; justify-content: center; border: none; }
	.submit-btn[disabled] { background: #ccc; color: #fff; }
	.submit-hint { font-size: 24rpx; color: #999; display: block; text-align: center; margin-top: 15rpx; }
	.success-modal { position: fixed; top: 0; left: 0; right: 0; bottom: 0; background-color: rgba(0, 0, 0, 0.6); display: flex; align-items: center; justify-content: center; z-index: 10000; }
	.success-content { background-color: #fff; border-radius: 20rpx; padding: 60rpx 40rpx; width: 80%; max-width: 600rpx; display: flex; flex-direction: column; align-items: center; }
	.success-icon { font-size: 80rpx; color: #67c23a; margin-bottom: 20rpx; }
	.success-title { font-size: 36rpx; font-weight: bold; color: #333; margin-bottom: 15rpx; }
	.success-text { font-size: 28rpx; color: #666; margin-bottom: 40rpx; text-align: center; }
	.success-btn { background-color: #409EFF; color: #fff; font-size: 28rpx; padding: 20rpx 60rpx; border-radius: 40rpx; border: none; }
	.success-tickets { display: block; padding: 8rpx 0; margin-top: -18rpx; margin-bottom: 28rpx; font-size: 26rpx; font-weight: 600; color: #409EFF; }

	/* 首次提交告知弹窗 */
	.notice-overlay { position: fixed; top: 0; left: 0; right: 0; bottom: 0; background-color: rgba(12, 16, 24, 0.62); display: flex; align-items: center; justify-content: center; z-index: 10001; }
	.notice-card { width: 88%; max-width: 660rpx; max-height: 86vh; background-color: #fff; border-radius: 28rpx; display: flex; flex-direction: column; overflow: hidden; }
	.notice-head { position: relative; padding: 40rpx 44rpx 22rpx; }
	.notice-title { font-size: 36rpx; font-weight: bold; color: #1f2430; display: block; }
	.notice-sub { font-size: 24rpx; color: #8b93a1; display: block; margin-top: 10rpx; }
	.notice-x { position: absolute; right: 34rpx; top: 32rpx; font-size: 32rpx; color: #b6bcc7; padding: 6rpx 10rpx; }
	.notice-body { padding: 0 44rpx; flex: 1 1 auto; min-height: 0; max-height: 60vh; overflow-y: auto; -webkit-overflow-scrolling: touch; }
	.notice-item { display: flex; padding: 20rpx 0; border-top: 2rpx solid #f2f4f7; }
	.notice-no { width: 44rpx; height: 44rpx; line-height: 44rpx; text-align: center; border-radius: 50%; background-color: #eef2ff; color: #5b6bd6; font-size: 24rpx; font-weight: bold; flex-shrink: 0; margin-right: 18rpx; }
	.notice-tx { flex: 1; }
	.notice-h { font-size: 28rpx; font-weight: bold; color: #1f2430; display: block; }
	.notice-p { font-size: 24rpx; color: #5d6573; line-height: 1.66; display: block; margin-top: 7rpx; }
	.notice-fade { position: sticky; bottom: 0; left: 0; height: 44rpx; margin: 0 -44rpx; background: linear-gradient(to top, #fff 34%, rgba(255, 255, 255, 0)); pointer-events: none; }
	.notice-copy { display: flex; align-items: center; margin-top: 16rpx; padding: 18rpx 22rpx; background-color: #f5f7fa; border-radius: 16rpx; }
	.copy-label { font-size: 24rpx; color: #8b93a1; margin-right: 14rpx; }
	.copy-val { font-size: 28rpx; font-weight: bold; color: #2b6cff; letter-spacing: 1rpx; flex: 1; }
	.copy-btn { font-size: 23rpx; color: #5b6bd6; padding: 8rpx 18rpx; border: 2rpx solid #c9d2ff; border-radius: 999rpx; }
	.notice-foot { position: relative; z-index: 2; background-color: #fff; padding: 22rpx 44rpx 32rpx; border-top: 2rpx solid #f2f4f7; }
	.notice-check { display: flex; align-items: center; margin-bottom: 20rpx; }
	.nbox { width: 36rpx; height: 36rpx; border-radius: 8rpx; border: 2rpx solid #c8cdd6; margin-right: 14rpx; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
	.nbox.on { background-color: #409EFF; border-color: #409EFF; }
	.ntick { font-size: 24rpx; color: #fff; line-height: 1; }
	.nlabel { font-size: 25rpx; color: #4a5261; }
	.notice-btn { width: 100%; height: 84rpx; line-height: 1; display: flex; align-items: center; justify-content: center; border-radius: 42rpx; background-color: #eef0f4; color: #9aa2ae; font-size: 30rpx; font-weight: bold; border: none; }
	.notice-btn.ready { background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: #fff; }
	.notice-tip { font-size: 22rpx; color: #8f97a3; display: block; text-align: center; margin-top: 14rpx; }

/* 顶部盒子卡：确认改的是哪一盒 */
	.box-card { background:#fff; border-radius:16rpx; padding:24rpx 28rpx; margin-bottom:24rpx; box-shadow:0 4rpx 20rpx rgba(0,0,0,0.05); }
	.box-card-top { display:flex; align-items:center; justify-content:space-between; }
	.box-card-id { font-size:30rpx; font-weight:700; color:#333; }
	.box-card-tag { font-size:22rpx; color:#409EFF; background:#ecf5ff; border-radius:999rpx; padding:4rpx 16rpx; }
	.box-card-tag.warn { color:#e6a23c; background:#fdf6ec; }
	.box-card-meta { display:block; margin-top:10rpx; font-size:24rpx; color:#909399; }
	.box-card-tip { display:block; margin-top:8rpx; font-size:24rpx; color:#606266; line-height:1.5; }

/* 要更正哪几项：自绘勾选，点整行都能切换 */
	.field-check { width:36rpx; height:36rpx; border-radius:50%; border:2rpx solid #c0c4cc; display:flex; align-items:center; justify-content:center; font-size:22rpx; color:#fff; flex:none; }
	.field-check.on { background:#409EFF; border-color:#409EFF; }
	.field-cur { margin-left:auto; max-width:62%; text-align:right; font-size:24rpx; color:#909399; }
	.field-modify-item { border-radius:12rpx; padding:18rpx 16rpx; }
	.field-modify-item.is-active { background:#fff; }

/* 参考资料折叠头 */
	.ref-head { display:flex; align-items:center; justify-content:space-between; padding:6rpx 0; }
	.ref-head-left { display:flex; align-items:center; }
	.ref-head-left .form-label { display:inline; margin-bottom:0; }
	.ref-badge { margin-left:12rpx; font-size:20rpx; color:#fff; background:#409EFF; border-radius:999rpx; padding:0 12rpx; line-height:30rpx; }
	.ref-toggle { font-size:24rpx; color:#409EFF; }
	.privacy-note { display:block; width:100%; margin-top:10rpx; font-size:20rpx; color:#b0b4bb; line-height:1.5; }

/* 用户名：输入框 + 「用微信昵称」按钮同排 */
	.name-row { display:flex; align-items:center; }
	.name-input { flex:1 1 auto; min-width:0; }
	.name-fetch { flex:0 0 auto; margin-left:12rpx; padding:0 20rpx; height:80rpx; display:flex; align-items:center; border-radius:10rpx; background:#ecf5ff; border:2rpx solid #b9dcff; }
	.name-fetch-text { font-size:24rpx; color:#409EFF; line-height:1; }
	/* 键盘顶部「微信昵称」提示条：贴在输入框下面，不遮挡表单 */
	.name-tip { margin-top:10rpx; padding:10rpx 14rpx; border-radius:8rpx; background:#fff8e6; border:1rpx solid #ffe3a3; }
	.name-tip-text { font-size:22rpx; color:#8a6d1f; line-height:1.5; }

	/* 条码输入框右侧的扫描键：13 位数字手敲太容易错，直接调相机回填 */
	.bc-row { display:flex; align-items:stretch; }
	.bc-input { flex:1 1 auto; width:auto; min-width:0; }
	.bc-scan { flex:0 0 auto; margin-left:12rpx; padding:0 18rpx; border-radius:10rpx;
		background:linear-gradient(135deg,#667eea 0%,#764ba2 100%);
		display:flex; align-items:center; justify-content:center; }
	.bc-scan-text { margin-left:8rpx; font-size:24rpx; line-height:1; color:#fff; }
	.scan-frame { position:relative; width:34rpx; height:34rpx; }
	.corner { position:absolute; width:13rpx; height:13rpx; border:3rpx solid #fff; box-sizing:border-box; }
	.corner.tl { left:0; top:0; border-right:none; border-bottom:none; border-top-left-radius:3rpx; }
	.corner.tr { right:0; top:0; border-left:none; border-bottom:none; border-top-right-radius:3rpx; }
	.corner.bl { left:0; bottom:0; border-right:none; border-top:none; border-bottom-left-radius:3rpx; }
	.corner.br { right:0; bottom:0; border-left:none; border-top:none; border-bottom-right-radius:3rpx; }
	.scan-line { position:absolute; left:3rpx; right:3rpx; top:50%; height:3rpx; margin-top:-2rpx; background:#fff; }
	.name-hint { margin-top:10rpx; margin-bottom:0; }

/* 隐私勾选：自定义选框（原生 checkbox 会自己翻转一次，和 @click 叠加就失控） */
	.privacy-section { display:flex; flex-wrap:wrap; align-items:center; }
	.privacy-check { flex:0 0 auto; width:34rpx; height:34rpx; margin-right:12rpx; border-radius:8rpx; border:2rpx solid #c8ccd4; background:#fff; display:flex; align-items:center; justify-content:center; }
	.privacy-check.on { background:#409EFF; border-color:#409EFF; }
	.privacy-tick { font-size:24rpx; color:#fff; line-height:1; }
	.privacy-section .privacy-text { display:inline; margin-bottom:0; font-size:26rpx; color:#555; }
	.privacy-link { margin-left:6rpx; font-size:26rpx; color:#409EFF; }

/* 公开署名：独立一块，跟隐私政策视觉上分开（不是「同意协议」的一部分） */
	.credit-section { margin-top:18rpx; padding:18rpx 20rpx; border-radius:12rpx; background:#f7f9fc; border:1rpx solid #e8eef7; }
	.credit-head { display:flex; align-items:center; }
	.credit-section .privacy-check { margin-top:2rpx; }
	.credit-tx { flex:1 1 auto; min-width:0; }
	.credit-title { display:block; font-size:26rpx; color:#333; font-weight:500; }
	.credit-sub { display:block; margin-top:6rpx; margin-left:46rpx; font-size:21rpx; color:#909399; line-height:1.6; }

/* 条码问题：两种情况的二选一 */
	.bc-type-row { display:flex; gap:16rpx; margin-bottom:24rpx; }
	.bc-type { flex:1; padding:22rpx 18rpx; border-radius:14rpx; background:#f7f8fa; border:2rpx solid transparent; }
	.bc-type.on { background:#ecf5ff; border-color:#409EFF; }
	.bc-type-name { display:block; font-size:27rpx; color:#333; font-weight:600; }
	.bc-type-sub { display:block; margin-top:6rpx; font-size:22rpx; color:#909399; }
	.bc-type.on .bc-type-name { color:#409EFF; }

/* 照片九宫格 */
	.photo-grid { display:flex; flex-wrap:wrap; gap:16rpx; margin-top:16rpx; }
	.photo-item { position:relative; width:190rpx; height:190rpx; border-radius:12rpx; overflow:hidden; background:#f0f2f5; }
	.photo-img { width:100%; height:100%; display:block; }
	.photo-del { position:absolute; top:6rpx; right:6rpx; width:40rpx; height:40rpx; line-height:36rpx; text-align:center; border-radius:50%; background:rgba(0,0,0,0.55); color:#fff; font-size:28rpx; }
	.photo-state { position:absolute; left:0; right:0; bottom:0; padding:6rpx 0; text-align:center; font-size:20rpx; color:#fff; background:rgba(0,0,0,0.5); }
	.photo-state.fail { background:rgba(230,80,80,0.85); }
	.photo-add { width:190rpx; height:190rpx; border-radius:12rpx; border:2rpx dashed #c8cdd6; display:flex; flex-direction:column; align-items:center; justify-content:center; background:#fafbfc; }
	.photo-add-icon { font-size:46rpx; color:#b4bac4; line-height:1; }
	.photo-add-text { margin-top:8rpx; font-size:20rpx; color:#98a2b3; }

/* 干员列表区块 */
	.market-char-section {
		margin-top: 30rpx;
		padding: 24rpx;
		background: #f8f9fa;
		border-radius: 16rpx;
	}

/* 市价反馈区块 */
	.character-price-section {
		margin-top: 30rpx;
		padding: 24rpx;
		background: #f8f9fa;
		border-radius: 16rpx;
	}

	.character-price-section .section-title {
		font-size: 28rpx;
		font-weight: 600;
		color: #333;
		margin-bottom: 16rpx;
	}

	.market-price-tip {
		font-size: 24rpx;
		color: #999;
		margin-bottom: 20rpx;
	}

/* 干员选择chips */
	.character-chips {
		display: flex;
		flex-wrap: wrap;
		gap: 16rpx;
	}

	.character-chip {
		padding: 12rpx 24rpx;
		background: #fff;
		border: 2rpx solid #ddd;
		border-radius: 30rpx;
		font-size: 24rpx;
		color: #666;
	}

	.character-chip.selected {
		background: #409EFF;
		border-color: #409EFF;
		color: #fff;
	}

/* 手动新增干员 */
	.custom-char-row {
		display: flex;
		align-items: center;
		gap: 16rpx;
		margin-bottom: 20rpx;
		padding: 16rpx;
		background: #fff;
		border-radius: 12rpx;
		border: 2rpx dashed #dcdfe6;
	}

	.custom-char-input {
		flex: 1;
		height: 64rpx;
		background: #f5f7fa;
		border-radius: 8rpx;
		padding: 0 16rpx;
		font-size: 26rpx;
	}

	.custom-char-add-btn {
		padding: 12rpx 28rpx;
		background: #409EFF;
		border-radius: 30rpx;
		color: #fff;
		font-size: 24rpx;
	}

/* 市价填写区 */
	.price-input-area {
		background: #fff;
		border-radius: 12rpx;
		padding: 20rpx;
	}

	.price-char-item {
		margin-bottom: 24rpx;
		padding-bottom: 24rpx;
		border-bottom: 1rpx solid #eee;
	}

	.price-char-item:last-child {
		margin-bottom: 0;
		padding-bottom: 0;
		border-bottom: none;
	}

	.price-char-header {
		display: flex;
		justify-content: space-between;
		align-items: center;
		margin-bottom: 16rpx;
	}

	.price-char-name {
		font-size: 26rpx;
		font-weight: 600;
		color: #333;
	}

	.price-char-remove {
		font-size: 24rpx;
		color: #f56c6c;
	}

	.price-inputs-row {
		display: flex;
		gap: 20rpx;
	}

	.price-input-group {
		flex: 1;
		display: flex;
		align-items: center;
		gap: 12rpx;
	}

	.price-input-label {
		font-size: 24rpx;
		color: #666;
		min-width: 60rpx;
	}

	.price-input {
		flex: 1;
		height: 64rpx;
		background: #f5f7fa;
		border-radius: 8rpx;
		padding: 0 16rpx;
		font-size: 26rpx;
	}
	
/* 隐私协议弹窗 */
.privacy-modal {
	position: fixed;
	top: 0; left: 0; right: 0; bottom: 0;
	background-color: rgba(0, 0, 0, 0.6);
	display: flex;
	align-items: center;
	justify-content: center;
	z-index: 1000;
}
.privacy-content {
	width: 80%;
	max-width: 600rpx;
	background-color: #fff;
	border-radius: 16rpx;
	overflow: hidden;
}
.privacy-header {
	padding: 30rpx;
	background-color: #409EFF;
	text-align: center;
}
.privacy-title {
	font-size: 32rpx;
	font-weight: bold;
	color: #fff;
}
.privacy-body {
	padding: 40rpx 30rpx;
}
.privacy-text {
	display: block;
	font-size: 28rpx;
	color: #333;
	line-height: 1.6;
	margin-bottom: 20rpx;
}
.privacy-footer {
	display: flex;
	padding: 20rpx 30rpx 40rpx;
	gap: 20rpx;
}
.privacy-btn {
	flex: 1;
	padding: 20rpx 0;
	border-radius: 8rpx;
	text-align: center;
	line-height: 1.5;
	margin: 0;
	border: none;
}
.privacy-btn.cancel {
	background-color: #f0f0f0;
}
.privacy-btn.confirm {
	background-color: #409EFF;
}
.privacy-btn .btn-text {
	font-size: 28rpx;
	color: #666;
}
.privacy-btn.confirm .btn-text {
	color: #fff;
}
	/* 推荐提 PR 提示 */
	.pr-notice {
		background: rgba(64, 158, 255, .10);
		border: 1px solid rgba(64, 158, 255, .30);
		border-radius: 16rpx;
		padding: 22rpx 24rpx;
		margin-bottom: 24rpx;
	}
	.pr-notice-title {
		display: block;
		font-size: 28rpx;
		font-weight: 700;
		color: #1f6feb;
		line-height: 1.5;
	}
	.pr-notice-desc {
		display: block;
		margin-top: 6rpx;
		font-size: 24rpx;
		line-height: 1.65;
		color: #4a5568;
	}
	.pr-notice-btn {
		margin-top: 16rpx;
		padding: 14rpx 0;
		text-align: center;
		border-radius: 999rpx;
		background: #1f6feb;
	}
	.pr-notice-btn-t {
		font-size: 26rpx;
		font-weight: 600;
		color: #ffffff;
	}
	.theme-ark .pr-notice,
	.theme-liquidDark .pr-notice {
		background: rgba(122, 179, 255, .12);
		border-color: rgba(122, 179, 255, .32);
	}
	.theme-ark .pr-notice-title,
	.theme-liquidDark .pr-notice-title { color: #7ab3ff; }
	.theme-ark .pr-notice-desc,
	.theme-liquidDark .pr-notice-desc { color: #c8ccd4; }
	.theme-jieyuan .pr-notice {
		background: rgba(226, 88, 132, .07);
		border-color: rgba(226, 88, 132, .25);
	}
	.theme-jieyuan .pr-notice-title { color: #c0406e; }
	.theme-jieyuan .pr-notice-btn { background: #e25884; }

	/* 我的反馈工单入口：跟随主题着色 */
	.theme-ak .my-tickets-entry { background: #fdfdfb; border-color: rgba(246, 84, 14, 0.35); border-radius: 8rpx; }
	.theme-ak .my-tickets-entry-t,
	.theme-ak .my-tickets-entry-arrow { color: #f6540e; }
	.theme-ark .my-tickets-entry,
	.theme-liquidDark .my-tickets-entry { background: rgba(255, 106, 38, 0.12); border-color: rgba(255, 106, 38, 0.35); }
	.theme-ark .my-tickets-entry-t,
	.theme-ark .my-tickets-entry-arrow,
	.theme-liquidDark .my-tickets-entry-t,
	.theme-liquidDark .my-tickets-entry-arrow { color: #ff8a52; }
	.theme-jieyuan .my-tickets-entry { background: #fffaf7; border-color: rgba(226, 88, 132, 0.35); }
	.theme-jieyuan .my-tickets-entry-t,
	.theme-jieyuan .my-tickets-entry-arrow { color: #e25884; }
	.theme-liquid .my-tickets-entry { background: rgba(255, 255, 255, 0.72); border-color: rgba(64, 158, 255, 0.35); }
</style>
