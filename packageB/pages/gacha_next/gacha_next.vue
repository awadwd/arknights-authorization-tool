<template>
  <view class="gn" :class="['gn-' + themeMode, { 'gn-wide': wideLayout }]">

    <!-- ==================== 首页 ==================== -->
    <view class="gn-home" v-if="scene === 'home'" :style="{ paddingTop: topPad + 'px' }">
      <view class="hd-line">
        <view class="hd-back" @click="goBack">‹ 返回</view>
        <view class="hd-brand">
          <text class="hd-mark">NEXT</text>
          <text class="hd-en">ARKNIGHTS PASSPORT</text>
        </view>
      </view>

      <view class="gn-title">模拟抽卡<text>Next</text></view>
      <view class="gn-sub">一大盒 14 抽 · 拆盒洗匀 · 自己挑一格</view>

      <view class="pick">
        <view class="pick-row">
          <text class="pick-label">分类</text>
          <view class="chips">
            <view
              v-for="t in typeChips"
              :key="t.key"
              class="chip"
              :class="{ on: selType === t.key }"
              @click="pickType(t.key)"
            >{{ t.label }}</view>
          </view>
        </view>
        <!-- 混池是把所有常规盒的款混在一起洗，本来就没有「这一盒」的概念，不放选盒入口 -->
        <view class="pick-row" v-if="!unsupported && selType !== 'mix'">
          <text class="pick-label">盒号</text>
          <view class="box-open" @click="sheetBox = true">
            <text class="box-open-id">{{ curBox ? curBox.id : '—' }}</text>
            <text class="box-open-meta">{{ curBox ? boxMeta : '选择盒号' }}</text>
            <text class="box-open-arrow">›</text>
          </view>
        </view>
      </view>

      <!-- 资源预载：立绘 / 音效 / 卡面样式提前备好，翻面那一下才不用等网 -->
      <view class="pre" v-if="!unsupported">
        <view class="pre-head">
          <view class="pre-title">
            <text class="pre-title-t">资源预载</text>
            <text class="pre-badge">预载体验更佳</text>
          </view>
          <view class="pre-act" :class="{ busy: preRunning }" @click="preRunning ? stopPreload() : startPreload()">
            {{ preRunning ? '停止' : (preReady ? '重新预载' : '开始预载') }}
          </view>
        </view>

        <view class="pre-tgs">
          <view class="pre-tg" :class="{ on: preCfg.img }" @click="togglePre('img')">
            <text class="pre-tg-n">立绘</text>
            <text class="pre-tg-s">{{ preCfg.img ? '开' : '关' }}</text>
          </view>
          <view class="pre-tg" :class="{ on: preCfg.audio }" @click="togglePre('audio')">
            <text class="pre-tg-n">音效</text>
            <text class="pre-tg-s">{{ preCfg.audio ? '开' : '关' }}</text>
          </view>
          <view class="pre-tg" :class="{ on: preCfg.style }" @click="togglePre('style')">
            <text class="pre-tg-n">卡面样式</text>
            <text class="pre-tg-s">{{ preCfg.style ? '开' : '关' }}</text>
          </view>
        </view>

        <view class="pre-bar" v-if="preRunning">
          <view class="pre-bar-fill" :style="{ width: prePct + '%' }"></view>
        </view>
        <text class="pre-note" :class="{ ok: !preRunning && preReady }">{{ preNote }}</text>
      </view>

      <!-- 联动 / 音律联觉：版式不同，暂未适配 -->
      <view class="no-support" v-if="unsupported">
        <text class="ns-badge">{{ unsupportedLabel }}</text>
        <text class="ns-title">这一类还没适配 Next 版</text>
        <text class="ns-desc">{{ unsupportedDesc }}</text>
        <view class="ns-btn" @click="goStable">
          <text class="ns-btn-main">前往模拟抽卡稳定版</text>
          <text class="ns-btn-sub">稳定版支持全部款式</text>
        </view>
        <text class="ns-foot">常规款仍可在本页拆盒 · 14 抽洗匀自选</text>
      </view>

      <!-- 摊开的白礼盒：单领/赠品不做盲抽，没有「盒里挑一格」这回事 -->
      <view class="hero" :style="boxThemeStyle" v-if="!unsupported && !isGift">
        <view class="hero-glow"></view>
        <view class="hero-box">
          <view class="hb-lid"></view>
          <view class="hb-face">
            <view class="hcol" v-for="(col, ci) in heroCols" :key="'h' + ci">
              <i v-for="(on, ni) in col" :key="'hi' + ci + ni" :class="{ off: !on }"></i>
            </view>
          </view>
        </view>
        <text class="hero-tag">{{ selType === 'mix' ? '常规款混抽' : '本期 · ' + (curBox ? curBox.id : '') }}</text>
      </view>

      <view class="draw-area" v-if="!unsupported">
        <view class="pool-stat">
          <text class="pool-stat-main">{{ isGift ? giftPool.length : remain }}<i>/</i>{{ isGift ? giftPool.length : total }}</text>
          <text class="pool-stat-label">{{ isGift ? '这一盒全部卡面 · 可直接观赏' : (residualMode ? '残盒 · 少 ' + residualMissing + ' 张 · 剩 ' + remain + '/' + total + ' 包' : '本盒剩余 / 共 ' + total + ' 包') }}</text>
        </view>
        <view class="btn-draw" @click="isGift ? openGiftView() : draw()">
          <text class="btn-draw-main">{{ isGift ? '开 始 观 赏' : (remain > 0 ? '进 盒 挑 一 包' : '这 盒 空 了') }}</text>
          <text class="btn-draw-sub">{{ isGift ? '单领 / 赠品不做盲抽' : (remain > 0 ? '¥25 · 自己选位置' : '点这里 · 换新盒') }}</text>
        </view>
        <view class="draw-links">
          <view class="link-btn" @click="openHistory">抽卡记录</view>
          <text class="dot">·</text>
          <view class="link-btn" @click="resetBox">开新盒</view>
          <text class="dot">·</text>
          <view class="link-btn" @click="pickType('mix')">超级大混池</view>
        </view>
        <view class="draw-links draw-links-extra" v-if="!isGift && !unsupported">
          <view class="link-btn" :class="{ 'is-on': residualPref }" @click="toggleResidualMode">{{ residualPref ? '残盒模式 · 关' : '抽残盒' }}</view>
          <text class="dot">·</text>
          <view class="link-btn" :class="{ 'is-dim': !canFinishRest }" @click="finishRestBox">一键端剩余盒</view>
        </view>
      </view>

      <view class="home-foot">
        <text class="hf-line">玩家自制模拟器 · 与鹰角网络官方无关 · 仅供娱乐</text>
        <view class="hf-link" @click="openLicenses">
          <text class="hf-link-t">开源协议说明</text>
        </view>
      </view>
    </view>

    <!-- ==================== 单领 / 赠品：直接观赏卡面 ==================== -->
    <view class="gn-gift" v-else-if="scene === 'gift'">
      <view class="gn-gift">
        <view class="gf-hud" :style="{ top: (sbh + 12) + 'px' }">
          <view class="hud-btn" @click="closeGift">✕</view>
          <text class="hud-mid">{{ curBox ? '#' + curBox.id : '' }} · 单领/赠品</text>
          <text class="hud-count">{{ giftPool.length }} 张</text>
        </view>
        <view class="gf-body" :style="{ paddingTop: (sbh + 56) + 'px' }">
          <text class="gf-tip">这一类没有盲抽与整盒之分，盒里每一张都是确定款 —— 点开直接看卡面。</text>
          <view class="gf-grid">
            <view
              v-for="(g, i) in giftPool"
              :key="'gf' + i"
              class="gf-cell"
              :class="{ 'gf-e2': g.elite === 2 }"
              @click="pickGift(i)"
            >
              <image class="gf-img" :src="g.art" mode="aspectFill" />
              <view class="gf-slug" :style="giftCellSlug(g)"></view>
              <text class="gf-cn">{{ g.name }}</text>
              <text class="gf-name">{{ (g.style && g.style.en) || g.name }}</text>
              <text class="gf-tag">{{ g.elite === 2 ? 'E2' : 'E1' }}</text>
            </view>
          </view>
          <text class="gf-tip" v-if="!giftPool.length">这个盒号没有可观赏的卡面数据。</text>
        </view>

        <!-- 放大：整张卡 + 左右翻页 -->
        <view v-if="giftCard" class="cv-mask">
          <view class="cv-backdrop" @click="giftIdx = -1"></view>
          <view class="cv-stage">
            <view class="cv-card" :class="{ 'show-back': giftBack }" @click.stop="giftBack = !giftBack">
              <view class="cw-card">
<view class="face gb" :class="{ e2: giftCard.elite === 2 }">
                  <view class="gb-bg" :style="giftBackFace.bg"></view>
                  <image v-if="giftBackFace.art" class="gb-art" :src="giftBackFace.art" mode="aspectFill" />
                  <view class="gb-fade" :style="giftBackFace.fade"></view>
                  <image v-if="giftBackFace.crest" class="gb-crest" :src="giftBackFace.crest" mode="aspectFit" />
                  <view class="gb-spine">
                    <view class="gb-spine-code" :style="giftBackFace.barcodeDark"></view>
                    <text class="gb-spine-t">RHODES ISLAND INC.</text>
                  </view>
                  <view class="gb-corner" :style="giftBackFace.corner"></view>
                  <view class="gb-strip" :style="giftBackFace.strip"></view>
                  <image v-if="giftBackFace.classSrc" class="gb-class" :src="giftBackFace.classSrc" mode="aspectFit" />
                  <view class="gb-info">
                    <text class="gb-name">{{ giftBackFace.name }}</text>
                    <text class="gb-sub">{{ giftBackFace.codeText }}</text>
                    <view class="gb-row">
                      <text class="gb-tag">STAFF</text>
                      <text class="gb-role">{{ giftBackFace.roleEn }}</text>
                    </view>
                    <text class="gb-fac">{{ giftBackFace.faction }}</text>
                  </view>
                  <text class="gb-foot1">— ARKNIGHTS —</text>
                  <text class="gb-foot2">Operator of Rhodes Islan · ©HYPERGRYPH</text>
                  <text class="gb-logo">明日方舟</text>
                </view>

                <view class="face front" :class="{ e2: giftCard.elite === 2 }">
                    <view class="f-art">
                      <image v-if="giftCard.art" class="f-art-img" :src="giftCard.art" mode="aspectFill" />
                    </view>
                    <view class="f-shade"></view>
                    <view class="f-slug" :style="giftFace.slug"></view>
                    <view class="f-wash" v-if="giftCard.elite === 2" :style="giftFace.wash"></view>
                    <view class="f-strip" :style="giftFace.strip"></view>
                    <view class="f-crest" v-if="giftFace.crest">
                      <image class="f-crest-img" :src="giftFace.crest" mode="aspectFit" />
                    </view>
                    <view class="f-barcode" :style="giftFace.barcode"></view>
                    <text class="f-pin">{{ giftFace.codeText }}</text>
                    <image class="f-deco" src="/static/gacha/deco_e1.png" mode="aspectFill" />
                    <image class="f-class" :src="giftFace.classSrc" mode="aspectFit" />
                    <view class="f-name" :class="[giftFace.nameCls, { 'has-sub': !!giftFace.nameSub }]" :style="giftFace.nameStyle">
                      <text class="f-name-main">{{ giftFace.nameMain }}</text>
                      <text v-if="giftFace.nameSub" class="f-name-sub" :style="giftFace.nameSubStyle">{{ giftFace.nameSub }}</text>
                    </view>
                    <text class="f-code" :class="{ 'push-down': !!giftFace.nameSub }">{{ giftFace.codeText }}</text>
                    <text class="f-tag" :class="{ 'push-down': !!giftFace.nameSub }">STAFF</text>
                    <text class="f-role">{{ giftFace.role }}</text>
                    <view class="f-sleeve"></view>
                    <view class="f-wm">
                      <text>ARKNIGHTS PASSPORT</text>
                      <text>方舟通行证谷子查询工具 · 禁止印刷</text>
                      <text>© HYPERGRYPH · NON-COMMERCIAL</text>
                      <text>ARKNIGHTS PASSPORT</text>
                      <text>方舟通行证谷子查询工具 · 禁止印刷</text>
                      <text>© HYPERGRYPH · NON-COMMERCIAL</text>
                      <text>ARKNIGHTS PASSPORT</text>
                      <text>方舟通行证谷子查询工具 · 禁止印刷</text>
                      <text>© HYPERGRYPH · NON-COMMERCIAL</text>
                    </view>
                  </view>
              </view>
            </view>
            <view class="cv-info">
              <text class="cv-name">{{ giftCard.name }}</text>
              <text class="cv-meta">{{ giftCard.elite === 2 ? '精二' : '精一' }} · {{ giftCard.boxId }} · {{ giftCard.code }}</text>
              <text class="cv-price">{{ giftCard.price ? '参考市价 ¥' + giftCard.price : '参考市价 —' }}</text>
              <view class="cv-report" @click="openStyleFeedbackOf(giftCard.name)">
                <text class="cv-report-t">干员样式有误？点我反馈</text>
              </view>
            </view>
            <text class="cv-tip">点空白处关闭</text>
            <view
              class="gv-nav prev"
              :class="{ off: giftIdx <= 0 }"
              @click.stop="giftPrev"
            >‹</view>
            <view
              class="gv-nav next"
              :class="{ off: giftIdx >= giftPool.length - 1 }"
              @click.stop="giftNext"
            >›</view>
          </view>
          <text class="cv-close" @click="giftIdx = -1">✕</text>
        </view>
      </view>
    </view>

    <!-- ==================== 拆卡舞台 ==================== -->
    <view class="gn-stage" :class="{ 'stage-flash': flash }" :style="boxThemeStyle" v-else>
      <view class="stage-hud" :style="{ top: (sbh + 12) + 'px' }">
        <view class="hud-btn" @click="closeStage">✕</view>
        <text class="hud-mid">{{ hudText }}</text>
        <text class="hud-count">{{ remainLabel }}</text>
        <view class="hud-btn hud-sfx" :class="{ off: !sfxOn }" @click="toggleSfx">♪</view>
      </view>

      <!-- 盒内一览：固定位置（按盒内干员顺序，不按洗牌顺序），翻面完成后把抽走的划线置灰；可折叠 -->
      <view class="slot-table" :class="{ folded: !slotTableOpen }" :style="{ top: (sbh + 52) + 'px' }">
        <view class="st-head" :class="{ 'is-locked': residualMode }" @click.stop="toggleSlotTable">
          <text class="st-title">本盒一览</text>
          <text class="st-count">{{ takenCount }}/{{ total }}</text>
          <text class="st-toggle">{{ residualMode ? '残盒禁用' : (slotTableOpen ? '收起 ▲' : '展开 ▼') }}</text>
        </view>
        <view class="st-grid" v-if="slotTableOpen && !residualMode">
          <view class="st-row" v-for="(row, ri) in slotTableRows" :key="'sr' + ri">
            <view
              class="st-cell"
              v-for="(cell, ci) in row"
              :key="'sc' + ci"
              :class="{ done: cell.done, empty: cell.empty }"
            >
              <template v-if="!cell.empty">
                <text class="st-name">{{ cell.name }}</text>
                <text class="st-e">{{ cell.e === 2 ? '精二' : '精一' }}</text>
              </template>
            </view>
          </view>
        </view>
        <view class="st-off" v-if="residualMode">抽残盒 · 本盒一览已禁用</view>
      </view>

      <view class="deck">

        <!-- 层 1：白色礼盒（盒顶撕拉封条 → 撕开后摊平成平面） -->
        <view
          class="case"
          :class="caseCls"
          @touchstart="topDown"
          @touchmove.stop.prevent="topMove"
          @touchend="topUp"
          @touchcancel="topUp"
        >
          <view class="case-lid">
            <view class="cl-face"></view>
            <!-- 撕口（封条撕走后露出的黑缝） -->
            <view class="ct-gap"></view>
            <!-- 盒顶撕拉封条（横向撕开） -->
            <view class="ct-rip" :style="ripStyle">
              <view class="ct-teeth top"></view>
              <view class="ct-teeth bot"></view>
              <text class="ct-rip-t">撕开此处</text>
              <view class="ct-grip"><i></i></view>
            </view>
            <text class="ct-mark">RHODES ISLAND</text>
          </view>
          <view class="case-body">
            <view class="case-inner">
              <view class="col" v-for="(col, ci) in caseCols" :key="'c' + ci">
                <view
                  v-for="s in col"
                  :key="'p' + s.i"
                  class="pk"
                  :class="{ taken: s.taken && pickedSlot !== s.i, picked: pickedSlot === s.i }"
                  @click="pickSlot(s.i)"
                >
                  <text class="pk-no">#{{ boxNo }}</text>
                  <view class="pk-lb"><text>通行认证</text></view>
                </view>
              </view>
            </view>
          </view>
          <text class="case-tip" v-if="phase === 'case' || phase === 'toptear'">
            {{ topPull > 0.02 ? '松手 · 撕开盒顶' : '横向撕开盒顶封条' }}
          </text>
        </view>

        <!-- 层 2：绿色镭射袋（摊平后 → 向上抽出卡） -->
        <view
          class="pouch"
          :class="pouchCls"
          :style="pouchStyle"
          @touchstart="pouchDown"
          @touchmove.stop.prevent="pouchMove"
          @touchend="pouchUp"
          @touchcancel="pouchUp"
        >
          <view class="p-foil"></view>
          <view class="p-tex"></view>
          <view class="p-shine"></view>
          <view class="p-seam-l"></view>
          <view class="p-seam-r"></view>

          <!-- 印刷 -->
          <view class="p-print">
            <!-- RHODES | ARKNIGHTS / ISLAND | AUTHORIZATION（黑墨两行） -->
            <view class="p-tick"></view>
            <view class="p-sub">
              <text>RHODES | ARKNIGHTS</text>
              <text>ISLAND | AUTHORIZATION</text>
            </view>

            <!-- 亮黄横条 -->
            <view class="p-band"></view>

            <!-- 明日方舟 · 朝陇山 -->
            <view class="p-brand">
              <text class="pb-ar">明日方舟</text>
              <view class="pb-co">
                <view class="pb-mascot"></view>
                <view class="pb-tag">
                  <text class="pb-cn">朝陇山</text>
                  <text class="pb-en">CHOEARTH</text>
                </view>
              </view>
            </view>

            <!-- 白标签：54 ｜ 通行认证 / 挂饰 ｜ ARKNIGHTS -->
            <view class="p-label">
              <text class="pl-no">{{ boxNo }}</text>
              <view class="pl-txt">
                <text class="pl-l1">通行认证<text class="pl-sm"> / 挂饰</text></text>
                <text class="pl-l2">ARKNIGHTS</text>
              </view>
            </view>

            <!-- 左下斜杠组 -->
            <view class="p-dash"><i></i><i></i><i></i><i></i></view>

            <text class="p-copy">© HYPERGRYPH</text>
          </view>

          <!-- 锯齿撕线 -->
          <view class="p-tear"></view>

          <!-- 撕口 -->
          <view class="p-mouth"><view class="pm-fiber"></view></view>
        </view>

        <!-- 层 3：通行证卡（背面朝外 → 翻面见人） -->
        <view class="card-wrap" :class="cardCls" :style="cardStyle" @click="tapCard">
          <view class="cw-card">

            <!-- 卡背：抽出来的第一眼是这个面，不带任何干员信息 -->
<view class="face gb" :class="{ e2: card.elite === 2 }">
              <view class="gb-bg" :style="stageBack.bg"></view>
              <image v-if="stageBack.art" class="gb-art" :src="stageBack.art" mode="aspectFill" />
              <view class="gb-fade" :style="stageBack.fade"></view>
              <image v-if="stageBack.crest" class="gb-crest" :src="stageBack.crest" mode="aspectFit" />
              <view class="gb-spine">
                <view class="gb-spine-code" :style="stageBack.barcodeDark"></view>
                <text class="gb-spine-t">RHODES ISLAND INC.</text>
              </view>
              <view class="gb-corner" :style="stageBack.corner"></view>
              <view class="gb-strip" :style="stageBack.strip"></view>
              <image v-if="stageBack.classSrc" class="gb-class" :src="stageBack.classSrc" mode="aspectFit" />
              <view class="gb-info">
                <text class="gb-name">{{ stageBack.name }}</text>
                <text class="gb-sub">{{ stageBack.codeText }}</text>
                <view class="gb-row">
                  <text class="gb-tag">STAFF</text>
                  <text class="gb-role">{{ stageBack.roleEn }}</text>
                </view>
                <text class="gb-fac">{{ stageBack.faction }}</text>
              </view>
              <text class="gb-foot1">— ARKNIGHTS —</text>
              <text class="gb-foot2">Operator of Rhodes Islan · ©HYPERGRYPH</text>
              <text class="gb-logo">明日方舟</text>
            </view>

            <view class="face front" :class="{ e2: card.elite === 2 }">
                <view class="f-art">
                  <image v-if="card.art" class="f-art-img" :src="card.art" mode="aspectFill" />
                </view>
                <view class="f-shade"></view>
                <view class="f-slug" :style="stageFace.slug"></view>
                <view class="f-wash" v-if="card.elite === 2" :style="stageFace.wash"></view>
                <view class="f-strip" :style="stageFace.strip"></view>
                <view class="f-crest" v-if="stageFace.crest">
                  <image class="f-crest-img" :src="stageFace.crest" mode="aspectFit" />
                </view>
                <view class="f-barcode" :style="stageFace.barcode"></view>
                <text class="f-pin">{{ stageFace.codeText }}</text>
                <image class="f-deco" src="/static/gacha/deco_e1.png" mode="aspectFill" />
                <image class="f-class" :src="stageFace.classSrc" mode="aspectFit" />
                <view class="f-name" :class="[stageFace.nameCls, { 'has-sub': !!stageFace.nameSub }]" :style="stageFace.nameStyle">
                  <text class="f-name-main">{{ stageFace.nameMain }}</text>
                  <text v-if="stageFace.nameSub" class="f-name-sub" :style="stageFace.nameSubStyle">{{ stageFace.nameSub }}</text>
                </view>
                <text class="f-code" :class="{ 'push-down': !!stageFace.nameSub }">{{ stageFace.codeText }}</text>
                <text class="f-tag" :class="{ 'push-down': !!stageFace.nameSub }">STAFF</text>
                <text class="f-role">{{ stageFace.role }}</text>
                <view class="f-sleeve"></view>
                <view class="f-wm">
                  <text>ARKNIGHTS PASSPORT</text>
                  <text>方舟通行证谷子查询工具 · 禁止印刷</text>
                  <text>© HYPERGRYPH · NON-COMMERCIAL</text>
                  <text>ARKNIGHTS PASSPORT</text>
                  <text>方舟通行证谷子查询工具 · 禁止印刷</text>
                  <text>© HYPERGRYPH · NON-COMMERCIAL</text>
                  <text>ARKNIGHTS PASSPORT</text>
                  <text>方舟通行证谷子查询工具 · 禁止印刷</text>
                  <text>© HYPERGRYPH · NON-COMMERCIAL</text>
                </view>
              </view>
            </view>

          </view>
        </view>
      </view>

      <text class="gn-hint">{{ hint }}</text>

      <!-- 结果条 -->
      <view class="gn-result" v-if="phase === 'flipped'">
        <view class="rs-left">
          <text class="rs-name">{{ card.name }}</text>
          <text class="rs-meta">{{ card.elite === 2 ? '精二' : '精一' }} · {{ card.boxId }} · {{ card.code }}</text>
        </view>
        <view class="rs-right">
          <text class="rs-price">{{ card.price ? '¥' + card.price : '—' }}</text>
          <text class="rs-note">参考市价</text>
        </view>
        <view class="rs-actions">
          <view class="btn-ghost" v-if="canFinishRest" @click="finishRestBox">一键端剩余盒</view>
          <view class="btn-ghost" @click="closeStage">收 下</view>
          <view class="btn-solid" v-if="remain > 0" @click="again">再 抽 一 包</view>
          <view class="btn-solid" v-else @click="finishBox">换 新 盒</view>
        </view>
        <view class="rs-report" @click="openStyleFeedback">
          <text class="rs-report-t">干员样式有误？点我反馈</text>
        </view>
      </view>

    <!-- ==================== 盒号抽屉 ==================== -->
    <view v-if="sheetBox" class="sheet-mask" @click="sheetBox = false"></view>
    <view v-if="sheetBox" class="sheet sheet-tall">
      <view class="sheet-head">
        <text class="sheet-title">选择盒号<text class="sheet-title-sub">还能开 {{ openBoxCount }} 盒</text></text>
        <text class="sheet-close" @click="sheetBox = false">✕</text>
      </view>
      <view class="sheet-search">
        <input class="sheet-input" v-model="kw" placeholder="搜索盒号 / 干员名" />
      </view>
      <scroll-view class="sheet-list sheet-grow" scroll-y>
        <view v-for="b in filteredBoxes" :key="b.id" class="box-row" :class="{ on: curBox && curBox.id === b.id, empty: leftOf(b) === 0 }" @click="chooseBox(b)">
          <text class="box-row-id">{{ b.id }}</text>
          <view class="box-row-info">
            <text class="box-row-name">{{ b.names }}</text>
          </view>
          <text class="box-row-tag" :class="{ zero: leftOf(b) === 0 }">{{ leftOf(b) === 0 ? '已抽空' : '剩 ' + leftOf(b) + '/' + total }}</text>
        </view>
      </scroll-view>
    </view>

    <!-- ==================== 记录抽屉 ==================== -->
    <view v-if="sheetHist" class="sheet-mask" @click="sheetHist = false"></view>
    <view v-if="sheetHist" class="sheet sheet-tall">
      <view class="sheet-head">
        <text class="sheet-title">抽卡记录<text class="sheet-title-sub">点一条看卡面</text></text>
        <text class="sheet-close" @click="sheetHist = false">✕</text>
      </view>
      <view class="hist-stats">
        <view class="hstat"><b>{{ hist.length }}</b><text>总抽数</text></view>
        <view class="hstat"><b>{{ e2Count }}</b><text>精二</text></view>
        <view class="hstat"><b>{{ uniqueCount }}</b><text>不同干员</text></view>
      </view>
      <scroll-view class="hist-list sheet-grow" scroll-y>
        <view v-for="(h, i) in hist" :key="i" class="hrow" @click="openCard(i)">
          <text class="hrow-name">{{ h.name }}</text>
          <text v-if="h.elite === 2" class="hrow-e2">精二</text>
          <text class="hrow-meta">{{ h.boxId }} · {{ h.time }}</text>
          <text class="hrow-view">卡面 ›</text>
        </view>
        <view v-if="!hist.length" class="empty">还没有抽过卡</view>
      </scroll-view>
    </view>

    <!-- ==================== 记录：回看抽出过的卡面 ==================== -->
    <!-- 关闭只由「背景层」和右上角 ✕ 负责：内容层不放任何会冒泡到 mask 的关闭处理器，
         否则点「精一/精二」「去抽一发」都会被当成点空白处直接退出 -->
    <view v-if="viewCard" class="cv-mask">
      <view class="cv-backdrop" @click="closeCard"></view>
      <view class="cv-stage">
        <view class="cv-card" :class="{ 'show-back': viewBack }" @click.stop="viewBack = !viewBack">
          <view class="cw-card">

<view class="face gb" :class="{ e2: viewCard.elite === 2 }">
              <view class="gb-bg" :style="viewBackFace.bg"></view>
              <image v-if="viewBackFace.art" class="gb-art" :src="viewBackFace.art" mode="aspectFill" />
              <view class="gb-fade" :style="viewBackFace.fade"></view>
              <image v-if="viewBackFace.crest" class="gb-crest" :src="viewBackFace.crest" mode="aspectFit" />
              <view class="gb-spine">
                <view class="gb-spine-code" :style="viewBackFace.barcodeDark"></view>
                <text class="gb-spine-t">RHODES ISLAND INC.</text>
              </view>
              <view class="gb-corner" :style="viewBackFace.corner"></view>
              <view class="gb-strip" :style="viewBackFace.strip"></view>
              <image v-if="viewBackFace.classSrc" class="gb-class" :src="viewBackFace.classSrc" mode="aspectFit" />
              <view class="gb-info">
                <text class="gb-name">{{ viewBackFace.name }}</text>
                <text class="gb-sub">{{ viewBackFace.codeText }}</text>
                <view class="gb-row">
                  <text class="gb-tag">STAFF</text>
                  <text class="gb-role">{{ viewBackFace.roleEn }}</text>
                </view>
                <text class="gb-fac">{{ viewBackFace.faction }}</text>
              </view>
              <text class="gb-foot1">— ARKNIGHTS —</text>
              <text class="gb-foot2">Operator of Rhodes Islan · ©HYPERGRYPH</text>
              <text class="gb-logo">明日方舟</text>
            </view>

            <view class="face front" :class="{ e2: viewCard.elite === 2 }">
                <view class="f-art">
                  <image v-if="viewCard.art" class="f-art-img" :src="viewCard.art" mode="aspectFill" />
                </view>
                <view class="f-shade"></view>
                <view class="f-slug" :style="viewFace.slug"></view>
                <view class="f-wash" v-if="viewCard.elite === 2" :style="viewFace.wash"></view>
                <view class="f-strip" :style="viewFace.strip"></view>
                <view class="f-crest" v-if="viewFace.crest">
                  <image class="f-crest-img" :src="viewFace.crest" mode="aspectFit" />
                </view>
                <view class="f-barcode" :style="viewFace.barcode"></view>
                <text class="f-pin">{{ viewFace.codeText }}</text>
                <image class="f-deco" src="/static/gacha/deco_e1.png" mode="aspectFill" />
                <image class="f-class" :src="viewFace.classSrc" mode="aspectFit" />
                <view class="f-name" :class="[viewFace.nameCls, { 'has-sub': !!viewFace.nameSub }]" :style="viewFace.nameStyle">
                  <text class="f-name-main">{{ viewFace.nameMain }}</text>
                  <text v-if="viewFace.nameSub" class="f-name-sub" :style="viewFace.nameSubStyle">{{ viewFace.nameSub }}</text>
                </view>
                <text class="f-code" :class="{ 'push-down': !!viewFace.nameSub }">{{ viewFace.codeText }}</text>
                <text class="f-tag" :class="{ 'push-down': !!viewFace.nameSub }">STAFF</text>
                <text class="f-role">{{ viewFace.role }}</text>
                <view class="f-sleeve"></view>
                <view class="f-wm">
                  <text>ARKNIGHTS PASSPORT</text>
                  <text>方舟通行证谷子查询工具 · 禁止印刷</text>
                  <text>© HYPERGRYPH · NON-COMMERCIAL</text>
                  <text>ARKNIGHTS PASSPORT</text>
                  <text>方舟通行证谷子查询工具 · 禁止印刷</text>
                  <text>© HYPERGRYPH · NON-COMMERCIAL</text>
                  <text>ARKNIGHTS PASSPORT</text>
                  <text>方舟通行证谷子查询工具 · 禁止印刷</text>
                  <text>© HYPERGRYPH · NON-COMMERCIAL</text>
                </view>
              </view>
            </view>

          </view>
        <view class="cv-info">
          <text class="cv-name">{{ viewCard.name }}</text>
          <text class="cv-meta">{{ viewCard.elite === 2 ? '精二' : '精一' }} · {{ viewCard.boxId || '—' }}<text v-if="viewCard.code"> · {{ viewCard.code }}</text></text>
          <text class="cv-price" v-if="!previewOn">{{ viewCard.price ? '参考市价 ¥' + viewCard.price : '参考市价 —' }}</text>

          <!-- 预览：精一/精二切换 → 免责说明 → 去抽一发 -->
          <view class="pv-bar" v-if="previewOn">
            <view class="pv-seg" v-if="previewE2Art">
              <text class="pv-seg-i" :class="{ on: viewCard.elite === 1 }" @click="setPreviewElite(1)">精一</text>
              <text class="pv-seg-i" :class="{ on: viewCard.elite === 2 }" @click="setPreviewElite(2)">精二</text>
            </view>
            <text class="pv-box-pos" v-if="previewTargets.length > 1">盒号 {{ previewBoxId }} · {{ previewName }}（{{ previewIdx + 1 }}/{{ previewTargets.length }}）· 左右按钮切换干员</text>
            <view class="pv-roster" v-if="previewTargets.length > 1">
              <view
                v-for="n in previewTargets"
                :key="n"
                class="pv-chip"
                :class="{ on: n === previewName }"
                @click.stop="pickPreviewChar(n)"
              ><text class="pv-chip-t">{{ n }}</text></view>
            </view>
            <text class="pv-note">卡面为本地模拟渲染，与官方实物存在差距，仅供参考，以实物为准</text>
            <view class="pv-go" @click="goDrawFromPreview">
              <text class="pv-go-t">去 抽 一 发</text>
              <text class="pv-go-s">盲抽只选位置 · 不指定角色</text>
            </view>
          </view>

          <!-- 反馈放最后：预览态下主角是「去抽一发」，别让反馈按钮抢在上面 -->
          <view class="cv-report" @click="openStyleFeedbackOf(viewCard.name)">
            <text class="cv-report-t">干员样式有误？点我反馈</text>
          </view>
        </view>
        <text class="cv-tip">{{ previewOn ? '点空白处返回' : '点空白处关闭' }}</text>
        <!-- 预览模式：同一盒内的干员左右切换（未适配/无有效卡面的干员已在列表里跳过） -->
        <view
          v-if="previewOn && previewTargets.length > 1"
          class="pv-nav prev"
          :class="{ off: previewIdx <= 0 }"
          @click.stop="previewPrev"
        >‹</view>
        <view
          v-if="previewOn && previewTargets.length > 1"
          class="pv-nav next"
          :class="{ off: previewIdx >= previewTargets.length - 1 }"
          @click.stop="previewNext"
        >›</view>
      </view>
      <text class="cv-close" @click="closeCard">✕</text>
    </view>

    <!-- ==================== 一键端剩余盒：按随机抽出顺序列出 ==================== -->
    <view v-if="restOpen" class="gn-rest-mask" @click="restOpen = false">
      <view class="gn-rest-card" @click.stop>
        <view class="gn-rest-head">
          <text class="gn-rest-title">一键端盒 · 共 {{ restResult.length }} 张</text>
          <text class="gn-rest-sub">按随机抽出顺序列出</text>
          <text class="gn-rest-close" @click="restOpen = false">✕</text>
        </view>
        <scroll-view class="gn-rest-list" scroll-y>
          <view v-for="(r, i) in restResult" :key="i" class="gn-rest-row">
            <text class="gn-rest-no">{{ i + 1 }}</text>
            <image v-if="r.art" class="gn-rest-thumb" :src="r.art" mode="aspectFill" />
            <view class="gn-rest-mid">
              <text class="gn-rest-name">{{ r.name }}</text>
              <text class="gn-rest-meta">{{ r.elite === 2 ? '精二' : '精一' }} · {{ r.code }}</text>
            </view>
            <text class="gn-rest-price">{{ r.price ? '¥' + r.price : '—' }}</text>
          </view>
        </scroll-view>
        <view class="gn-rest-btn" @click="restOpen = false"><text>知道了</text></view>
      </view>
    </view>

    <ak-music-bar />
  </view>
</template>

<script>
import artMap from './gacha-art.js';
import * as sfx from '@/utils/gachaSfx.js';
import { referencePrice } from '@/utils/marketPrice.js';
import { isEnabled as isBoxSyncEnabled } from '@/utils/boxDataSync.js';
import { readPriceTable, refreshPriceTable } from '@/utils/priceTable.js';
import { styleOf, windowGradient, windowFade, factionLogo, inkOf, splitEnName } from '@/utils/charStyle.js';
import { charMeta } from '@/utils/charMeta.js';
import { markDailyTask } from '@/utils/dailyTask.js';
import * as preload from '@/utils/preload.js';
import * as boxColors from '@/utils/boxColors.js';
import wideLayout, { isShell } from '@/utils/wideLayout.js';
import { isMpLoggedIn, syncGachaWithAccount, pushGachaToAccount } from "@/utils/mpAccount.js";

/* 价格统一取整（参考价/千岛价都可能带小数），无效值返回 undefined 表示「没有价」 */
function rint(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : undefined;
}

/* 英文名字号要按「实际宽度」定，不能按字符数分级 —— `LUO XIAOHEI` 11 个字符
   按字符数会被判成 l1（最大号），结果直接被卡面宽度截成 `LUO XIAO…`。
   这里按字宽表估一个相对宽度（大写字母 / 窄字 / 空格分别取不同的 em 值），
   再反解出能塞进 72% 卡宽的字号。
   系数是用 446 个名字在真实字体下的排版宽度反推出来的，宁可略保守也不要截断：
   最宽的「SKADI THE CORRUPTING HEART」实测算下来占 69%，离右缘硬边界 75.5% 还有余量。
   注意：卡面统一 toUpperCase 渲染，所以表里只需cover大写；西里尔 / 变音字母按 0.74 估。 */
const NAME_AVAIL = 0.72;   // 目标占宽（相对卡宽），右缘硬边界是 75.5%
const NAME_MAX = 0.134;    // 上限 = 官方大号标题
const NAME_MIN = 0.046;    // 下限，再小就没法看了
const NARROW = "Iil`'\u2019.,:;!|";

function nameWidthEm(text) {
  let w = 0;
  for (const ch of String(text || '')) {
    if (ch === ' ') w += 0.33;
    else if (NARROW.indexOf(ch) >= 0) w += 0.34;
    else if (ch === 'M' || ch === 'W') w += 0.95;
    else if (ch >= 'A' && ch <= 'Z') w += 0.72;
    else if (ch >= '0' && ch <= '9') w += 0.60;
    else w += 0.74;          // 俄文 / 变音字母
  }
  return w || 1;
}

/** 给定名字算字号（返回相对卡宽的倍数） */
export function fitNameSize(text) {
  const size = NAME_AVAIL / nameWidthEm(text);
  return Math.max(NAME_MIN, Math.min(NAME_MAX, size));
}

const STORE_DECK = 'gn2_deck_';
const STORE_SLOT = 'gn2_slots_';
const STORE_HIST = 'gn2_history';
const STORE_SEL = 'gn2_selected';

/* 职业中文 → 官方通行证上的英文职业名（卡面职业图标按它取图） */
const CLASS_EN = {
  '先锋': 'VANGUARD',
  '近卫': 'GUARD',
  '重装': 'DEFENDER',
  '狙击': 'SNIPER',
  '术师': 'CASTER',
  '医疗': 'MEDIC',
  '辅助': 'SUPPORTER',
  '特种': 'SPECIALIST'
};

/* 一大盒 14 抽（保配），盒内两列各 7 排；抽走一抽就空一格
   注意：盒内顺序是"洗匀"的，不是官方直邮那种按编号排好的顺序 */
const PACKS = 14;

/* 盒内 14 格的存档格式版本
   v3 = 按「款」记录：一格 = { c: 角色下标, e: 精一/精二 }
   旧版按「角色」记录，会让一个 7 角色的盒子里同名角色反复出现 → 必须重铺 */
const SLOT_VER = 3;

/* 盒类型归一：
   normal      常规款（走拆盒 14 抽）
   cooperation 联动款（数据结构与常规一致，已放开）
   special     单领 / 赠品（只有一款、没有盲抽与整盒之分，不做拆盒，直接看卡面）
   music       whitelist / ambience 音律联觉（另一套版式，转稳定版）
   注意 special 不能再并进 music：那一类用户要的是「观赏卡面」，不是「转稳定版」 */
function toBoxType(t) {
  const v = String(t || 'normal').toLowerCase();
  if (v === 'normal' || v === 'cooperation') return v;
  if (v === 'special') return 'gift';
  return 'music';
}

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

/* Code 39 编码表：9 个元素，n=窄(1) w=宽(3)，从条(bar) 开始交替 */
const C39 = {
  '0': 'nnnwwnwnn', '1': 'wnnwnnnnw', '2': 'nnwwnnnnw', '3': 'wnwwnnnnn', '4': 'nnnwwnnnw',
  '5': 'wnnwwnnnn', '6': 'nnwwwnnnn', '7': 'nnnwnnwnw', '8': 'wnnwnnwnn', '9': 'nnwwnnwnn',
  'A': 'wnnnnwnnw', 'B': 'nnwnnwnnw', 'C': 'wnwnnwnnn', 'D': 'nnnnwwnnw', 'E': 'wnnnwwnnn',
  'F': 'nnwnwwnnn', 'G': 'nnnnnwwnw', 'H': 'wnnnnwwnn', 'I': 'nnwnnwwnn', 'J': 'nnnnwwwnn',
  'K': 'wnnnnnnww', 'L': 'nnwnnnnww', 'M': 'wnwnnnnwn', 'N': 'nnnnwnnww', 'O': 'wnnnwnnwn',
  'P': 'nnwnwnnwn', 'Q': 'nnnnnnwww', 'R': 'wnnnnnwwn', 'S': 'nnwnnnwwn', 'T': 'nnnnwnwwn',
  'U': 'wwnnnnnnw', 'V': 'nwwnnnnnw', 'W': 'wwwnnnnnn', 'X': 'nwnnwnnnw', 'Y': 'wwnnwnnnn',
  'Z': 'nwwnwnnnn', '-': 'nwnnnnwnw', '.': 'wwnnnnwnn', ' ': 'nwwnnnwnn', '*': 'nwnnwnwnn'
};

export default {
  /* wideLayout 只在桌面壳内（Windows / macOS 的 chrome.webview）且宽度 ≥720 时为 true，
     手机 App / 小程序 / 普通浏览器恒为 false —— PC 双栏与鼠标手势都只挂在 .gn-wide 上。 */
  mixins: [wideLayout],

  data() {
    return {
      themeMode: 'dark',
      scene: 'home',
      loading: true,
      sbh: 0,               // 状态栏高度：自定义导航要自己让位

      boxes: [],
      selType: 'normal',
      selBoxId: '',
      kw: '',

      phase: 'case',        // case | toptear | opening | flat | picking | pouch | card | flipped
      topPull: 0,           // 盒顶撕拉进度 0..1
      sfxOn: true,          // 拆盒音效开关（存 storage，跨页面记忆）
      pull: 0,
      ty: 0,
      caseOpen: false,
      pouchIn: false,
      cardIn: false,
      cardOut: false,
      flipped: false,
      flash: false,
      hint: '',
      barcodeStyle: {},

      slotState: null,      // { order:[14], taken:[14], opened } —— order 是洗匀后的结果
      slotKey: '',          // 这份盒内打乱结果存在哪个 storage key
      pickedSlot: -1,
      slotTableOpen: true,  // 舞台右上角「本盒一览」是否展开
      residualPref: false,  // 抽残盒：开出的盒随机缺 6-9 张，且本盒一览禁用
      showBack: false,      // 舞台卡片：翻开后是否显示通行证背面
      viewBack: false,      // 回看弹层：是否翻到背面
      giftBack: false,      // 单领观赏：是否翻到背面
      restOpen: false,      // 一键端盒结果弹窗
      restResult: [],       // [{ name, elite, code, art, price }] 按随机抽出顺序
      boxLeftMap: {},       // 每个盒号还剩几抽（抽空一盒就少一盒）

      card: { name: '', elite: 1, art: '', code: '', boxId: '', price: null, nameEn: '', style: null },

      deck: [],
      hist: [],
      viewIdx: -1,          // 记录里正在回看的那一条（-1 = 没打开）

      /* ── 单张卡面预览（从盒详情点「通行证卡面」进来）──
         只画这一位干员，不进牌桌、不落抽卡记录、不动剩余抽数。 */
      previewOn: false,
      previewName: '',
      previewBoxId: '',
      previewElite: 1,

      sheetBox: false,
      sheetHist: false,

      /* ── 资源预载 ── */
      preCfg: { img: true, audio: true, style: true },
      preRunning: false,
      preDone: 0,
      preTotal: 0,
      preLabel: '',
      preNote: '',
      preToken: null,       // { cancelled } 用来中途叫停
      preState: { key: '', imgs: 0, total: 0, at: 0, audio: 0, style: false },

      /* ── 单领 / 赠品：不做盲抽，直接看卡面 ── */
      giftIdx: -1,

      /* ── 外盒配色（ctxz/txz boxColors 重映射，随包快照 + /api/box-colors 覆盖）── */
      boxColorMap: boxColors.currentDoc().boxes || {}
    };
  },

  computed: {
    topPad() {
      // 状态栏高度 + 一点呼吸位；H5 / 桌面端 statusBarHeight 为 0
      return Math.max(26, (this.sbh || 0) + 12);
    },
    /* 外盒配色（对齐 ctxz/txz 的用法：外盒 / 袋体 / 内袋端 = 盒号 box 色，条带印刷只做 accent 用 band 色）
       首页礼盒 + 抽卡舞台共用；没收录的盒号返回 {} 走 CSS 默认白盒绿袋 */
    boxThemeStyle() {
      const id = this.curBox ? this.curBox.id : '';
      const row = id && this.boxColorMap ? this.boxColorMap[id] : null;
      if (!row || typeof row.box !== 'string') return {};
      const band = typeof row.band === 'string' ? row.band : row.box;
      return {
        /* 外盒：主色 / 高光 / 暗部 / 纸盒内衬（浅色纸面）*/
        '--boxc': row.box,
        '--boxc-hi': boxColors.mixHex(row.box, '#ffffff', 0.36),
        '--boxc-lo': boxColors.mixHex(row.box, '#000000', 0.16),
        '--boxc-pale': boxColors.mixHex(row.box, '#ffffff', 0.80),
        '--boxc-pale-lo': boxColors.mixHex(row.box, '#ffffff', 0.66),
        /* 镭射袋 / 小盒内袋：跟随盒号主色（和 TXZ 内袋同色），不再是整片 band 色 */
        '--bagc': row.box,
        '--bagc-hi': boxColors.mixHex(row.box, '#ffffff', 0.42),
        '--bagc-lo': boxColors.mixHex(row.box, '#000000', 0.20),
        /* 条带 / 印刷 accent 用 band 色（袋面横条、封边锯齿、盒盖压条）*/
        '--bandc': band,
        '--bandc-hi': boxColors.mixHex(band, '#ffffff', 0.22),
        '--bandc-lo': boxColors.mixHex(band, '#000000', 0.20)
      };
    },
    typeChips() {
      return [
        { key: 'normal', label: '常规' },
        { key: 'cooperation', label: '联动' },
        { key: 'music', label: '音律联觉' },
        { key: 'gift', label: '单领/赠品' },
        { key: 'mix', label: '超级混池' }
      ];
    },
    /* 单领 / 赠品这一类：盒里只有一款（没有盲抽/整盒两条码的说法），
       所以不做拆盒与洗牌，直接摊开看卡面。 */
    isGift() {
      return this.selType === 'gift';
    },
    /* 联动款（cooperation）与常规款数据结构一致（人 + 精一/精二两款），
       盒体印刷只是视觉差异，已放开走同一套拆盒流程。
       音律联觉（whitelist·ambience）是纯中文盒号 + 另一套卡面版式，
       撕口和袋型都不同，仍然转稳定版。 */
    unsupported() {
      return this.selType === 'music';
    },
    unsupportedLabel() {
      return this.selType === 'music' ? '音律联觉款' : '联动款';
    },
    unsupportedDesc() {
      if (this.selType === 'music') {
        return '音律联觉款是纯中文盒号、卡面也是另一套版式，撕口和袋型都和常规款不一样，硬套会画错。这一款目前请用稳定版。';
      }
      return '联动款的盒体尺寸、内衬和卡面印刷都和常规款不同，Next 版还没做这层适配。这一款目前请用稳定版。';
    },
    poolBoxes() {
      // 混池只混已适配的常规款，避免把联动/音律的卡混进来
      if (this.selType === 'mix') return this.boxes.filter(b => b.type === 'normal');
      return this.boxes.filter(b => b.type === this.selType);
    },
    /* 本盒要预热的立绘：精一 + 精二都算，去重后最多 14 张 */
    boxArts() {
      const box = this.curBox;
      if (!box) return [];
      const out = [];
      box.chars.forEach((c) => {
        const pair = artMap[c.name] || [];
        if (pair[0]) out.push(pair[0]);
        if (pair[1] && pair[1] !== pair[0]) out.push(pair[1]);
      });
      return out;
    },
    preKey() {
      const box = this.curBox;
      return box ? box.id : '';
    },
    preReady() {
      // 依赖 preState 才会在预载跑完后重算；只读 storage 的话视图不会刷新
      const st = this.preState || {};
      return !!this.preKey && st.key === this.preKey && st.total > 0 && st.imgs >= st.total;
    },
    prePct() {
      if (!this.preTotal) return 0;
      return Math.max(2, Math.min(100, Math.round(this.preDone / this.preTotal * 100)));
    },
    curBox() {
      const list = this.poolBoxes;
      if (!list.length) return null;
      return list.find(b => b.id === this.selBoxId) || list[0];
    },
    boxNo() {
      if (this.selType === 'mix') return 'MIX';   // 混池没有盒号，别借用第一个常规盒的编号
      const id = this.curBox ? this.curBox.id : '0';
      const m = String(id).match(/\d+/);
      return m ? String(parseInt(m[0], 10)) : String(id);
    },
    boxMeta() {
      const b = this.curBox;
      if (!b) return '';
      // 款数 = 角色 × 精一/精二（没有精一的角色只算一款），14 款正好铺满一大盒
      return this.variantCountOf(b) + ' 款 · ' + (b.names || '').split(' / ').slice(0, 3).join(' ');
    },
    /* 这一盒一共几包：7 角色 × (精一+精二) = 14；4 角色就只有 8（与稳定版 totalCount 同源） */
    poolLen() {
      const st = this.slotState;
      if (st && Array.isArray(st.order) && st.order.length) return st.order.length;
      return this.curBox ? this.variantCountOf(this.curBox) : PACKS;
    },
    total() {
      return this.poolLen;
    },
    remain() {
      return this.poolLen - this.takenCount;
    },
    /* 盒内每一抽的位置：左列前一半，右列后一半 */
    slots() {
      const st = this.slotState;
      const out = [];
      for (let i = 0; i < this.poolLen; i++) {
        out.push({ i, taken: !!(st && st.taken && st.taken[i]) });
      }
      return out;
    },
    takenCount() {
      const st = this.slotState;
      if (!st || !st.taken) return 0;
      let n = 0;
      for (let i = 0; i < this.poolLen; i++) if (st.taken[i]) n++;
      return n;
    },
    /* 本盒一览的条目：固定位置，不展示洗牌后的顺序。
       按 list 页里盒内干员的顺序（盒内 chars 顺序）排，同一干员精一在左、精二在右；
       每格仍带原始格号 i，用来判断这一款是否已被抽走。 */
    slotTableEntries() {
      const st = this.slotState;
      const box = this.curBox;
      if (!st || !Array.isArray(st.order) || !box) return [];
      const boxOrder = {};
      this.poolBoxes.forEach((b, idx) => { boxOrder[b.id] = idx; });
      const list = [];
      for (let i = 0; i < st.order.length; i++) {
        const hit = this.slotChar(i);
        if (!hit) continue;   // 老存档留下的空位，不占表格
        const o = st.order[i];
        let c = -1;
        let e = 0;
        if (o && typeof o === 'object') { c = typeof o.c === 'number' ? o.c : -1; e = o.e || 0; }
        else if (typeof o === 'number') { c = o; e = 0; }
        list.push({
          i,
          name: hit.char.name,
          e: e || 1,
          c,
          sortBox: boxOrder[hit.boxId] == null ? 9999 : boxOrder[hit.boxId]
        });
      }
      list.sort((a, b) => (a.sortBox - b.sortBox) || (a.c - b.c) || (a.e - b.e) || (a.i - b.i));
      return list;
    },
    /* 舞台右上角一览：按固定位置两列排布（每行 2 格）。
       已抽走 = 翻面动画完成（phase 变成 flipped）后才划线置灰；
       正在抽、还没翻面的那一格不算。 */
    slotTableRows() {
      const st = this.slotState;
      const cells = this.slotTableEntries.map((en) => {
        const taken = !!(st && st.taken && st.taken[en.i]);
        const done = taken && (this.pickedSlot !== en.i || this.phase === 'flipped');
        return { i: en.i, name: en.name, e: en.e, done, empty: false };
      });
      const rows = [];
      for (let r = 0; r < cells.length; r += 2) {
        const row = [cells[r]];
        if (r + 1 < cells.length) row.push(cells[r + 1]);
        else row.push({ i: -1, name: '', e: 0, done: false, empty: true });
        rows.push(row);
      }
      return rows;
    },
    caseCols() {
      const half = Math.ceil(this.poolLen / 2);
      return [this.slots.slice(0, half), this.slots.slice(half)];
    },
    /* 首页小盒面：同一盒 14 抽的缩略，抽走一抽就熄一格 */
    heroCols() {
      const cols = this.caseCols;
      return [
        cols[0].map(s => !s.taken),
        cols[1].map(s => !s.taken)
      ];
    },
    remainLabel() {
      return this.remain + ' 抽';
    },
    residualMode() {
      const st = this.slotState;
      return !!(st && st.residual);
    },
    residualMissing() {
      const st = this.slotState;
      return st && st.residual ? (Number(st.missing) || 0) : 0;
    },
    canFinishRest() {
      return this.selType !== 'gift' && this.takenCount >= 1 && this.remain > 0;
    },
    hudText() {
      const tag = this.residualMode ? ' · 残盒' : '';
      if (this.selType === 'mix') return '超级混池 · 共 ' + this.poolLen + ' 抽' + tag;
      return '#' + this.boxNo + ' · 共 ' + this.poolLen + ' 抽' + tag;
    },
    filteredBoxes() {
      const k = this.kw.trim();
      const list = this.poolBoxes;
      if (!k) return list;
      return list.filter(b => b.id.indexOf(k) >= 0 || (b.names || '').indexOf(k) >= 0);
    },
    openBoxCount() {
      return this.poolBoxes.filter(b => this.leftOf(b) > 0).length;
    },
    caseCls() {
      return {
        in: this.scene === 'stage',
        opened: this.caseOpen,
        out: this.pouchIn,
        pickable: this.phase === 'flat'
      };
    },
    pouchCls() {
      // cut = 已选了某一抽，袋口敞开可抽卡
      return {
        in: this.pouchIn,
        gone: this.cardOut,
        cut: this.phase === 'picking' || this.phase === 'pouch'
          || this.phase === 'card' || this.phase === 'flipped'
      };
    },
    pouchStyle() {
      return { '--pull': String(this.pull) };
    },
    ripStyle() {
      return { '--r': String(this.topPull) };
    },
    cardCls() {
      return {
        in: this.cardIn,
        front: this.cardOut,
        reveal: this.flipped,
        'show-back': this.showBack
      };
    },
    cardStyle() {
      return { '--ty': this.ty + 'px' };
    },
    /* ── 卡面派生 ─────────────────────────────────────────────── */
    /* 三处卡面（抽卡舞台 / 记录回看 / 单领观赏）都用 faceOf() 算一套绑定，
       省得同样的 style 逻辑抄三份、改一处漏两处。 */
    stageFace() { return this.faceOf(this.card); },
    viewFace() { return this.faceOf(this.viewCard); },
    giftFace() { return this.faceOf(this.giftCard); },
    stageBack() { return this.backOf(this.card); },
    viewBackFace() { return this.backOf(this.viewCard); },
    giftBackFace() { return this.backOf(this.giftCard); },
    e2Count() {
      return this.hist.filter(h => h.elite === 2).length;
    },
    uniqueCount() {
      return new Set(this.hist.map(h => h.name)).size;
    },
    /* 单领 / 赠品：这一盒里能直接观赏的卡（每款一张，不洗不乱） */
    giftPool() {
      const box = this.curBox;
      if (!box) return [];
      const out = [];
      box.chars.forEach((c, i) => {
        this.variantsOfChar(c, i).forEach((v) => {
          const pair = artMap[c.name] || [];
          const art = v.e === 2 ? (pair[1] || pair[0] || c.av || '') : (pair[0] || pair[1] || c.av || '');
          out.push({
            name: c.name,
            elite: v.e === 2 ? 2 : 1,
            art,
            code: 'AK' + String(box.id).replace(/\D/g, '').padStart(3, '0') + (v.e === 2 ? 'E2' : 'E1'),
            boxId: box.id,
            price: v.e === 2 ? c.p2 : c.p1,
            style: styleOf(c.name, art)
          });
        });
      });
      return out;
    },
    /* 正在放大观赏的那一张 */
    giftCard() {
      if (this.giftIdx < 0) return null;
      return this.giftPool[this.giftIdx] || null;
    },
    /* 预览模式：本盒内可预览的干员（常规/联动盒；只收真有立绘的，顺序与盒内一致）。
       单角色入口与「本盒卡面」入口共用这一份名单，左右按钮 / 顶部干员片切换。
       没带盒号的旧入口兜底成只预览当前这一位。 */
    previewTargets() {
      if (!this.previewOn) return [];
      const box = this.boxes.find(b => String(b.id) === String(this.previewBoxId || ''));
      if (box && (box.type === 'normal' || box.type === 'cooperation')) {
        const names = [];
        box.chars.forEach(c => {
          const n = String(c.name || '').trim();
          if (!n || names.indexOf(n) >= 0) return;
          if (!this.hasPreviewArt(n)) return;
          names.push(n);
        });
        if (names.length) {
          if (this.previewName && names.indexOf(this.previewName) < 0 && this.hasPreviewArt(this.previewName)) {
            names.unshift(this.previewName);
          }
          return names;
        }
      }
      return this.previewName && this.hasPreviewArt(this.previewName) ? [this.previewName] : [];
    },
    previewIdx() {
      return this.previewTargets.indexOf(this.previewName);
    },
    /* 预览的这一位有没有真正的精二立绘（没有就别给「精二」切换，否则两张一模一样） */
    previewE2Art() {
      const pair = artMap[this.previewName] || [];
      const e1 = pair[0] || '';
      const e2 = pair[1] || '';
      return /_2\.png/i.test(e2) && e2 !== e1;
    },
    /* 记录里点开的那一条 → 还原成一张完整的卡（老记录没存图的按名字+精一/精二补） */
    viewCard() {
      /* 预览模式：只按名字现场拼一张，和 hist / 牌桌完全无关 */
      if (this.previewOn) {
        if (!this.previewName) return null;
        const elite = this.previewElite === 2 && this.previewE2Art ? 2 : 1;
        const art = this.artOf(this.previewName, elite);
        return {
          name: this.previewName,
          nameEn: '',
          elite,
          art,
          price: null,
          code: this.previewCodeOf(elite),
          boxId: this.previewBoxId || '',
          style: styleOf(this.previewName, art)
        };
      }
      if (this.viewIdx < 0) return null;
      const h = this.hist[this.viewIdx];
      if (!h) return null;
      const elite = h.elite === 2 ? 2 : 1;
      return {
        name: h.name,
        nameEn: h.nameEn || '',
        elite,
        art: h.art || this.artOf(h.name, elite),
        price: h.price == null ? null : h.price,
        code: h.code || '',
        boxId: h.boxId || '',
        // 记录里没存样式，按名字 + 立绘现场再算一遍（数据更新后回看也跟着变）
        style: styleOf(h.name, h.art || this.artOf(h.name, elite))
      };
    }
  },

  onLoad(q) {
    const opt = q || {};
    try {
      const info = uni.getSystemInfoSync();
      this.sbh = info.statusBarHeight || 0;
    } catch (e) {}
    this.sfxOn = sfx.isEnabled();
    try {
      const t = uni.getStorageSync('themeMode');
      if (t === 'light') this.themeMode = 'light';
      const h = uni.getStorageSync(STORE_HIST);
      if (Array.isArray(h)) this.hist = h;
      const sel = uni.getStorageSync(STORE_SEL);
      if (sel && sel.boxId) { this.selBoxId = sel.boxId; this.selType = sel.type || 'normal'; }
      this.residualPref = uni.getStorageSync('gn2_residual_pref') === '1';
    } catch (e) {}
    // 已登录微信则与账号里的抽卡记录合并（预览模式只画卡面，不碰历史）
    if (String(opt.preview || '') !== '1') this.pullAccountHistory();

    /* 从盒详情点「通行证卡面」进来：?preview=1&char=干员名&box=盒号
       只画这一张，不洗牌、不进牌桌、不写抽卡记录。 */
    if (String(opt.preview || '') === '1' && this.applyPreviewQuery(opt)) {
      this.loadData(true);
      this.ensurePreviewBox();
      this.syncPrices();
      this.preCfg = preload.getConfig();
      this.preState = preload.getState();
      this.refreshPreNote();
      this.refreshBoxColors();
      return;
    }

    this.loadData();
    this.syncPrices();
    // 卡面配色 / 音效 / 立绘：按用户设置预载，关着的时候仍然能用，只是翻卡要等网
    this.preCfg = preload.getConfig();
    this.preState = preload.getState();
    this.refreshPreNote();
    this.refreshBoxColors();
    if (preload.anyEnabled() && !this.preReady) {
      // 上次没预载过本盒 → 自动跑一次，用户什么都不用点
      setTimeout(() => { this.startPreload(true); }, 600);
    } else if (this.preCfg.style) {
      // 已经预载过立绘：样式数据还是回源校一次（20KB，改得慢但不该一直用旧的）
      preload.preloadStyle().catch(function () {});
    }
  },

  onUnload() {
    // 离开页面把播放器全释放，别留一堆 InnerAudioContext 在后台
    try { sfx.dispose(); } catch (e) {}
    // #ifdef H5
    this.unbindPcMouse();
    // #endif
  },

  onReady() {
    // #ifdef H5
    // PC 壳内把盒顶撕拉 / 抽出通行证两段手势接到鼠标上（手机端仍走触摸事件）
    this.bindPcMouse();
    // #endif
  },

  methods: {
    /* ---------- 鼠标手势（仅 PC 壳内生效，等价触摸事件，不影响安卓 / 小程序） ---------- */
    pointerOf(e) {
      const t = (e && e.touches && e.touches[0])
        || (e && e.changedTouches && e.changedTouches[0])
        || e || {};
      return { x: t.clientX || 0, y: t.clientY || 0 };
    },

    bindPcMouse() {
      // #ifdef H5
      if (this._pcBound || typeof document === 'undefined' || !isShell()) return;
      this._pcBound = true;
      this._pcMode = '';
      this._pcDocDown = (e) => {
        if (!this.wideLayout || (e.button !== undefined && e.button !== 0)) return;
        const t = e.target;
        if (!t || !t.closest) return;
        if (t.closest('.gn .case')) {
          this._pcMode = 'top';
          this.topDown(e);
        } else if (t.closest('.gn .pouch')) {
          this._pcMode = 'pouch';
          this.pouchDown(e);
        }
        if (this._pcMode) e.preventDefault();
      };
      this._pcDocMove = (e) => {
        if (this._pcMode === 'top') this.topMove(e);
        else if (this._pcMode === 'pouch') this.pouchMove(e);
      };
      this._pcDocUp = (e) => {
        const mode = this._pcMode;
        this._pcMode = '';
        if (mode === 'top') this.topUp(e);
        else if (mode === 'pouch') this.pouchUp(e);
      };
      document.addEventListener('mousedown', this._pcDocDown);
      document.addEventListener('mousemove', this._pcDocMove);
      document.addEventListener('mouseup', this._pcDocUp);
      // #endif
    },

    unbindPcMouse() {
      // #ifdef H5
      if (!this._pcBound || typeof document === 'undefined') return;
      this._pcBound = false;
      this._pcMode = '';
      if (this._pcDocDown) document.removeEventListener('mousedown', this._pcDocDown);
      if (this._pcDocMove) document.removeEventListener('mousemove', this._pcDocMove);
      if (this._pcDocUp) document.removeEventListener('mouseup', this._pcDocUp);
      this._pcDocDown = null;
      this._pcDocMove = null;
      this._pcDocUp = null;
      // #endif
    },

    /* 一处算齐整张正面需要的绑定。
       版式照着官方实物（通行认证 17.0）：白脊 0–17.65% 印竖排条码，
       17.65% 起是色块，色块里英文名 / 编号 / 职业图标 / 阵营水印。 */
    faceOf(card) {
      const empty = {
        slug: {}, wash: {}, strip: {}, barcode: {},
        name: '', nameMain: '', nameSub: '', nameCls: 'l1', nameStyle: {}, nameSubStyle: null, codeText: '', role: '', classSrc: '', crest: ''
      };
      if (!card) return empty;
      const s = card.style || {};
      const isE2 = card.elite === 2;
      const colorTop = s.color || '#2a2f38';
      const win = Array.isArray(s.window) && s.window.length >= 2 ? s.window : [colorTop, colorTop];
      /* 通行证上印的永远是英文名，中文名一个都不许上卡（官方实体卡没有中文名）。
         数据没覆盖到的干员宁可空着，也不印中文 —— 印上去一眼就是假的。
         s.en 来自 Character_Style.json；card.nameEn 是老记录里存过的英文名。 */
      const latin = String(s.en || card.nameEn || '').trim();
      /* 只拦「中日韩汉字」。乌萨斯干员的官方名是俄文（Роса / Истина）、
         维多利亚的是带变音符的拉丁（Młynar / Wiš'adel / Yūtenji Nyamu），
         那些都必须原样印上去，不能一刀切成空。 */
      const name = /[\u3000-\u303f\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff00-\uffef]/.test(latin)
        ? ''
        : latin.toUpperCase();
      /* 超长名字（异格/SP）：自动查普通款前缀做主名，修饰后缀用更小字号排第二行 */
      const nameParts = splitEnName(name);
      const hasSub = !!nameParts.sub;
      const mainSize = fitNameSize(nameParts.main || name);
      const subSize = hasSub ? Math.min(0.066, Math.max(NAME_MIN, fitNameSize(nameParts.sub))) : 0;
      /* 名字带 “(愚人节单领)” 这类后缀的，去掉括号再查一次职业 */
      const meta = charMeta(card.name)
        || charMeta(String(card.name || '').replace(/[（(][^）)]*[）)]/g, '').trim())
        || {};
      const cls = CLASS_EN[meta.profession] || 'GUARD';
      const fac = String(s.factionEn || s.factionName || 'RHODES ISLAND').toUpperCase();
      const logo = factionLogo(s.faction);
      return {
        /* 精一：纯色块盖住下半身（只露半身）；
           精二：整块透明底，彩透渐变从右下角铺开、往左上淡出（覆盖整块下半部）。 */
        slug: isE2
          ? { backgroundColor: 'transparent', backgroundImage: windowFade(win) }
          : { background: colorTop },
        /* 精二再压一层「透色 + 玻璃棱」：上亮下暗，斜向细棱，整块不是一段死渐变 */
        wash: {
          backgroundImage:
            'linear-gradient(318deg, rgba(0,0,0,.30) 0%, rgba(0,0,0,.06) 26%,'
            + ' rgba(0,0,0,0) 46%),'
            + 'repeating-linear-gradient(112deg, rgba(255,255,255,.085) 0 1px,'
            + ' rgba(255,255,255,0) 1px 20px)'
        },
        /* 色块左缘那条杂色条 */
        strip: {
          backgroundImage: 'linear-gradient(180deg, ' + win[0] + ' 0%, '
            + (win[1] || win[0]) + ' 50%, ' + (win[Math.min(2, win.length - 1)] || win[0]) + ' 100%)'
        },
        barcode: this.code39Style(name || 'RHODES', 180, inkOf(colorTop)),
        name,
        nameMain: nameParts.main,
        nameSub: nameParts.sub,
        nameCls: name.length > 19 ? 'l3' : name.length > 12 ? 'l2' : 'l1',
        /* 主名（普通款名字）按标准宽度反解字号；有后缀时后缀单独小一号放第二行，
           主名不再跟着整段名字一起缩小 */
        nameStyle: {
          fontSize: 'calc(var(--cw) * ' + mainSize.toFixed(4) + ')',
          letterSpacing: hasSub ? '-.012em' : (name.length > 10 ? '-.032em' : '-.022em')
        },
        nameSubStyle: hasSub ? {
          fontSize: 'calc(var(--cw) * ' + subSize.toFixed(4) + ')',
          letterSpacing: '-.018em'
        } : null,
        codeText: card.code ? 'ARKNIGHTS - ' + card.code : 'ARKNIGHTS',
        role: cls + ' / ' + fac,
        classSrc: '/static/gacha/class/' + cls + '.png',
        crest: logo ? '/static/gacha/fac/' + logo + '.png' : ''
      };
    },

    /* 通行证「背面」：精一 = 上半镜像立绘 + 下半角色名纯色区域（全部填充主题色）；
       精二 = 整张镜像立绘融合主题色。参考 akmt-vector-studio 的背面素材。 */
    backOf(card) {
      const f = this.faceOf(card || {});
      const s = (card && card.style) || {};
      const color = s.color || '#2a2f38';
      const win = Array.isArray(s.window) && s.window.length >= 2 ? s.window : [color, color];
      const w1 = win[0] || color;
      const w2 = win[1] || w1;
      const w3 = win[Math.min(2, win.length - 1)] || w2;
      const e2 = !!card && card.elite === 2;
      const role = String(f.role || 'GUARD / RHODES ISLAND');
      const cls = role.split('/')[0].trim() || 'GUARD';
      const fac = role.split('/').slice(1).join('/').trim() || 'RHODES ISLAND';
      const code = (card && card.code) || 'RHODES';
      return {
        e2,
        bg: { backgroundColor: color },
        art: (card && card.art) || '',
        fade: {
          backgroundImage: e2
            ? 'linear-gradient(180deg, rgba(0,0,0,0) 48%, rgba(0,0,0,.55) 100%)'
            : 'linear-gradient(180deg, rgba(0,0,0,0) 32%, ' + color + ' 56%, ' + color + ' 100%)'
        },
        corner: { backgroundImage: 'linear-gradient(135deg, ' + w1 + ' 0 34%, ' + w2 + ' 34% 67%, ' + w3 + ' 67% 100%)' },
        strip: { backgroundImage: 'linear-gradient(180deg, ' + w1 + ' 0%, ' + w2 + ' 50%, ' + w3 + ' 100%)' },
        name: f.name || 'RHODES ISLAND',
        codeText: f.codeText || '',
        roleEn: cls + ' / ELITE OPERATORS',
        faction: fac,
        classSrc: f.classSrc,
        crest: f.crest,
        barcodeDark: this.code39Style(code, 180, 'rgba(20,22,26,.86)')
      };
    },

    /* ---------- 数据 ---------- */
    loadData(quiet) {
      let raw = null;
      try { raw = uni.getStorageSync('arknightsData'); } catch (e) {}
      if (!raw || !Array.isArray(raw) || !raw.length) {
        this.loading = false;
        /* 预览模式不弹窗：用户只是来看一张卡面，没数据也不该被打断 */
        if (!quiet) {
          uni.showModal({
            title: '还没有盒号数据',
            content: '请先回首页点「更新干员数据」，再回来抽卡。',
            showCancel: false
          });
        }
        return;
      }
      const map = {};
      // 抽卡专用价格表：参考价优先，没有参考价的干员退回千岛价（都已取整）
      const T = readPriceTable();
      const pmap = T ? T.map : null;
      raw.forEach(b => {
        const id = String(b.Box_id || '').trim();
        if (!id) return;
        const type = toBoxType(b.Box_type);
        if (!map[id]) map[id] = { id, type, chars: [], names: '' };
        const box = map[id];
        // 一大盒 14 抽保配 → 必须读到 character14，不能只读到 10
        for (let i = 1; i <= 20; i++) {
          const c = b['character' + i];
          if (!c || !c.name) continue;
          if (box.chars.some(x => x.name === c.name)) continue;
          const nm = String(c.name).trim();
          const row = pmap ? pmap[id + '|' + nm] : null;
          const ref = referencePrice(c) || {};
          box.chars.push({
            name: nm,
            av: c.imageUrl || '',
            noE1: !!c.nolyELITE1,
            p1: row && row.E1 !== undefined && row.E1 !== null ? row.E1 : rint(ref.ELITE1),
            p2: row && row.E2 !== undefined && row.E2 !== null ? row.E2 : rint(ref.ELITE2)
          });
        }
      });
      const list = Object.keys(map).map(k => map[k]).filter(b => b.chars.length);
      list.forEach(b => { b.names = b.chars.map(c => c.name).join(' / '); });
      list.sort((a, b) => parseFloat(a.id) - parseFloat(b.id));
      this.boxes = list;
      this.loading = false;
      /* 预览模式只把盒号表装进来备用（「去抽一发」要用），
         不 refreshLeft / syncDeck —— 看一张卡面不该顺手把这盒洗了、还落一份存档 */
      if (quiet) return;
      this.refreshLeft();
      this.syncDeck();
    },

    // 后台校一次价格表，拿到就地把卡面价格换掉（不重铺牌序，避免正在抽的进度乱序）
    async syncPrices() {
      try {
        if (isBoxSyncEnabled() || !readPriceTable()) await refreshPriceTable(false);
      } catch (e) {}
      const t = readPriceTable();
      if (!t) return;
      this.boxes.forEach(b => {
        b.chars.forEach(c => {
          const row = t.map[b.id + '|' + c.name];
          if (!row) return;
          if (row.E1 !== undefined && row.E1 !== null) c.p1 = row.E1;
          if (row.E2 !== undefined && row.E2 !== null) c.p2 = row.E2;
        });
      });
    },

    /* 外盒配色：先用随包快照，再后台拉 /api/box-colors（有新鲜缓存时直接跳过） */
    refreshBoxColors() {
      try { this.boxColorMap = Object.assign({}, boxColors.currentDoc().boxes || {}); } catch (e) {}
      boxColors.loadBoxColors().then((doc) => {
        if (doc && doc.boxes) this.boxColorMap = Object.assign({}, doc.boxes);
      }).catch(() => {});
    },

    pickType(key) {
      this.selType = key;
      this.selBoxId = '';
      this.syncDeck();
      this.saveSel();
      this.refreshPreNote();
    },

    chooseBox(b) {
      this.selBoxId = b.id;
      this.sheetBox = false;
      this.syncDeck();
      this.saveSel();
      this.refreshPreNote();
      // 换了盒号就是另一批立绘，开着的预载顺手补上
      if (this.preCfg.img && !this.preRunning && !this.preReady) this.startPreload(true);
    },

    saveSel() {
      try { uni.setStorageSync(STORE_SEL, { boxId: this.curBox ? this.curBox.id : '', type: this.selType }); } catch (e) {}
    },

    /* 一盒 14 抽：order = 每一抽是哪位干员，taken = 这一抽是否已被取走 */
    syncDeck() {
      this.syncSlots();
      const box = this.curBox;
      if (!box) { this.deck = []; return; }
      // 单领/赠品走观赏视图，没有牌序，不用洗
      if (this.selType === 'gift') { this.deck = []; return; }
      if (this.selType === 'mix') {
        const all = [];
        this.boxes.forEach(b => b.chars.forEach((c, i) => all.push({ boxId: b.id, idx: i })));
        this.deck = shuffle(all);
        return;
      }
      this.deck = shuffle(box.chars.map((_, i) => i));
    },

    syncSlots() {
      const box = this.curBox;
      if (!box) { this.slotState = null; return; }
      // 单领/赠品不做盲抽，别给它铺「盒内 14 格」的存档（会一直留在 storage 里）
      if (this.selType === 'gift') { this.slotState = null; this.slotKey = ''; return; }
      const key = this.selType === 'mix' ? (STORE_SLOT + 'mix') : (STORE_SLOT + box.id);
      let st = null;
      try { st = uni.getStorageSync(key); } catch (e) {}
      const shapeOk = st && Array.isArray(st.order) && st.order.length > 0
        && Array.isArray(st.taken) && st.taken.length === st.order.length;

      if (shapeOk && st.v === SLOT_VER) {
        this.slotKey = key;
        this.slotState = st;
        return;
      }

      // 新盒 / 老格式存档（按角色排，会出同盒重复卡面）→ 按「款」重铺
      let order = this.buildOrder(box);
      const drawn = shapeOk ? st.taken.filter(Boolean).length : 0;
      // 抽残盒：新开的盒随机缺 6-9 张
      let residual = false;
      let missing = 0;
      if (this.residualPref) {
        const r = this.applyResidual(order);
        order = r.order;
        missing = r.missing;
        residual = true;
      }
      const taken = new Array(order.length).fill(false);
      // 已经抽走的抽数原样保留：前 drawn 格置空（不再显示、不再出卡）
      for (let i = 0; i < drawn && i < order.length; i++) {
        taken[i] = true;
        order[i] = { c: -1, e: 0 };
      }
      st = { order, taken, opened: shapeOk ? !!st.opened : false, seq: key, v: SLOT_VER, residual, missing };
      try { uni.setStorageSync(key, st); } catch (e) {}
      this.slotKey = key;
      this.slotState = st;
    },

    /* 一个角色在盒里占几款：
       nolyELITE1=真 → 只有精一这一款（与 utils/boxWidget.js 的 single 判定一致）
       否则有精二立绘就精一/精二两款 */
    variantsOfChar(char, i) {
      const pair = artMap[char.name] || [];
      const e1 = pair[0] || '';
      const e2 = pair[1] || '';
      const hasE1 = /_1\.png/i.test(e1);
      const hasE2 = /_2\.png/i.test(e2) && e2 !== e1;
      if (char.noE1) return [{ c: i, e: 1 }];
      if (hasE1 && !hasE2) return [{ c: i, e: 1 }];
      if (!hasE1 && hasE2) return [{ c: i, e: 2 }];
      return [{ c: i, e: 1 }, { c: i, e: 2 }];
    },

    variantCountOf(box) {
      if (!box) return 0;
      let n = 0;
      box.chars.forEach((c, i) => { n += this.variantsOfChar(c, i).length; });
      return n;
    },

    /* 盒里的全部款：每款一张，整盒打乱（与稳定版 generateAllCards 一致）
       —— 不凑 14：7 角色 × 精一精二 = 14 款，4 角色就只有 8 款，硬补重复就是 bug */
    buildOrder(box) {
      if (this.selType === 'mix') {
        // 混池：所有常规盒的款进同一个池
        const all = [];
        this.poolBoxes.forEach(b => b.chars.forEach((c, i) => {
          this.variantsOfChar(c, i).forEach(v => all.push({ b: b.id, c: v.c, e: v.e }));
        }));
        if (!all.length) return [];
        const bag = shuffle(all);
        // 混池固定 14 抽；池子不足 14 款时才补位
        while (bag.length < PACKS) bag.push(all[Math.floor(Math.random() * all.length)]);
        return shuffle(bag.slice(0, PACKS));
      }
      const list = [];
      box.chars.forEach((c, i) => {
        this.variantsOfChar(c, i).forEach(v => list.push(v));
      });
      const bag = shuffle(list);
      // 一大盒物理上就是 14 包：款数超过 14 时随机取 14 款
      return bag.length > PACKS ? bag.slice(0, PACKS) : bag;
    },

    persistSlots() {
      const st = this.slotState;
      if (!st) return;
      const key = this.slotKey || (this.curBox ? STORE_SLOT + this.curBox.id : '');
      if (!key) return;
      try {
        uni.setStorageSync(key, {
          order: st.order.slice(), taken: st.taken.slice(), opened: !!st.opened, seq: key, v: SLOT_VER,
          residual: !!st.residual, missing: Number(st.missing) || 0
        });
      } catch (e) {}
    },

    /* 残盒：从完整牌序里随机去掉 6-9 张（至少留 1 张） */
    applyResidual(order) {
      const full = Array.isArray(order) ? order : [];
      const maxMiss = Math.max(0, full.length - 1);
      const miss = Math.min(maxMiss, 6 + Math.floor(Math.random() * 4));
      if (miss <= 0) return { order: full, missing: 0 };
      const idx = shuffle(full.map((_, i) => i)).slice(0, miss);
      const drop = {};
      idx.forEach((i) => { drop[i] = true; });
      return { order: full.filter((_, i) => !drop[i]), missing: miss };
    },

    /* 开一盒残盒：切到随机下一盒（排除当前盒），随机缺 6-9 张，并禁用本盒一览 */
    startResidualBox(excludeId) {
      const list = this.poolBoxes;
      if (!list.length) return;
      let pool = list.filter((b) => b.id !== excludeId);
      if (!pool.length) pool = list;
      const b = pool[Math.floor(Math.random() * pool.length)];
      this.selBoxId = b.id;
      try { uni.removeStorageSync(STORE_SLOT + b.id); } catch (e) {}
      try { uni.removeStorageSync(STORE_DECK + b.id); } catch (e) {}
      this.saveSel();
      this.slotState = null;
      this.slotTableOpen = false;
      this.syncDeck();
      this.refreshLeft();
      const miss = this.residualMissing;
      uni.showToast({ title: '残盒 #' + b.id + ' · 随机缺 ' + miss + ' 张', icon: 'none', duration: 1800 });
    },

    toggleResidualMode() {
      this.residualPref = !this.residualPref;
      try { uni.setStorageSync('gn2_residual_pref', this.residualPref ? '1' : ''); } catch (e) {}
      if (this.residualPref) {
        this.startResidualBox(this.curBox ? this.curBox.id : '');
      } else {
        this.slotTableOpen = true;
        this.resetBox();
      }
    },

    toggleSlotTable() {
      if (this.residualMode) {
        this.slotTableOpen = false;
        uni.showToast({ title: '抽残盒模式不可查看本盒一览', icon: 'none' });
        return;
      }
      this.slotTableOpen = !this.slotTableOpen;
    },

    resetBox() {
      // 残盒模式：「开新盒 / 换新盒」= 切到随机的下一盒残盒
      if (this.residualPref && this.selType !== 'gift') {
        this.startResidualBox(this.curBox ? this.curBox.id : '');
        return;
      }
      const box = this.curBox;
      if (box) {
        try { uni.removeStorageSync(STORE_SLOT + box.id); } catch (e) {}
        try { uni.removeStorageSync(STORE_DECK + box.id); } catch (e) {}
      }
      try { uni.removeStorageSync(STORE_SLOT + 'mix'); } catch (e) {}
      this.slotState = null;
      this.syncDeck();
      this.refreshLeft();
      uni.showToast({ title: '已换成新盒', icon: 'none' });
    },

    /* ---------- Code39 条码（真实编码，不是花纹） ---------- */
    code39Style(text, deg, ink) {
      deg = deg || 90;
      /* 白脊上的条码是深色油墨；卡背那条是浅色。不传就维持浅色默认。 */
      const inkOn = ink || 'rgba(248,249,240,.92)';
      const inkOff = 'rgba(0,0,0,0)';
      const chars = ('*' + String(text || '0')).toUpperCase().split('');
      const segs = [];
      let x = 0;
      chars.forEach((ch, i) => {
        const pat = C39[ch] || C39['-'];
        for (let k = 0; k < 9; k++) {
          const w = pat.charAt(k) === 'w' ? 3 : 1;
          segs.push({ x, w, bar: k % 2 === 0 });
          x += w;
        }
        if (i < chars.length - 1) { segs.push({ x, w: 1, bar: false }); x += 1; }
      });
      const total = x || 1;
      const stops = segs.map(s => {
        const a = (s.x / total * 100).toFixed(3);
        const b = ((s.x + s.w) / total * 100).toFixed(3);
        return (s.bar ? inkOn : inkOff) + ' ' + a + '% ' + b + '%';
      }).join(', ');
      return {
        backgroundImage: 'linear-gradient(' + deg + 'deg, ' + stops + ')',
        backgroundSize: '100% 100%',
        backgroundRepeat: 'no-repeat'
      };
    },

    /* 每个盒号还剩几抽：抽空的那一盒在列表里就是"已抽空" */
    refreshLeft() {
      const m = {};
      this.boxes.forEach(b => {
        let st = null;
        try { st = uni.getStorageSync(STORE_SLOT + b.id); } catch (e) {}
        let left = this.variantCountOf(b);
        if (st && Array.isArray(st.taken) && Array.isArray(st.order)
          && st.taken.length === st.order.length && st.order.length) {
          let n = 0;
          for (let i = 0; i < st.taken.length; i++) if (st.taken[i]) n++;
          left = st.order.length - n;
        }
        m[b.id] = left;
      });
      this.boxLeftMap = m;
    },

    leftOf(b) {
      const v = this.boxLeftMap[b.id];
      return typeof v === 'number' ? v : this.variantCountOf(b);
    },

    /* ---------- 进盒（不预先决定结果，由用户在盒里自己挑位置） ---------- */
    draw() {
      const box = this.curBox;
      if (!box) { uni.showToast({ title: '先选个盒号', icon: 'none' }); return; }
      this.syncSlots();
      if (this.remain <= 0) {
        uni.showModal({
          title: '这盒抽空了',
          content: '#' + box.id + ' 的 ' + this.poolLen + ' 抽已经全部取走，要换一盒新的吗？',
          confirmText: '换新盒',
          cancelText: '再等等',
          success: r => { if (r.confirm) this.resetBox(); }
        });
        return;
      }

      const opened = !!(this.slotState && this.slotState.opened);
      this.card = { name: '', elite: 1, art: '', code: '', boxId: '', price: null, nameEn: '' };
      this.barcodeStyle = {};
      this.scene = 'stage';
      // 盒顶没撕过 → 先撕；撕过的盒直接摊平，让用户继续在剩下的位置里挑
      this.phase = opened ? 'flat' : 'case';
      this.topPull = opened ? 1 : 0;
      this.caseOpen = opened;
      this.pouchIn = false;
      this.cardIn = false;
      this.cardOut = false;
      this.flipped = false;
      this.flash = false;
      this.pull = 0;
      this.ty = 0;
      this.pickedSlot = -1;
      this.showBack = false;
      this.hint = opened ? ('还剩 ' + this.remain + ' 抽 · 点一格') : '横向撕开盒顶封条';
    },

    /* 把某一抽的干员算成一张卡；slotElite 由这一格是「哪一款」决定，不再随机 */
    prepareCard(char, boxId, slotElite) {
      const pair = artMap[char.name] || [];
      const e1 = pair[0] || '';
      const e2 = pair[1] || '';
      // 只认文件名真的带 _1 / _2 的，避免把精二立绘当成精一
      const hasE1 = /_1\.png/i.test(e1);
      const hasE2 = /_2\.png/i.test(e2) && e2 !== e1;

      let elite;
      if (slotElite === 1 || slotElite === 2) elite = slotElite;   // 盒里那一格定的款
      else if (char.noE1) elite = 1;                      // nolyELITE1 = 只有精一
      else if (hasE1 && !hasE2) elite = 1;            // 只有精一立绘 → 只能出精一
      else if (!hasE1 && hasE2) elite = 2;            // 只有精二立绘 → 只能出精二
      else elite = Math.random() < 0.5 ? 1 : 2;

      const art = elite === 2
        ? (hasE2 ? e2 : (e1 || char.av || ''))
        : (hasE1 ? e1 : (e2 || char.av || ''));
      const price = elite === 2 ? char.p2 : char.p1;
      const code = 'AK' + String(boxId).replace(/\D/g, '').padStart(3, '0') + (elite === 2 ? 'E2' : 'E1');
      this.card = {
        name: char.name,
        elite,
        art,
        price,
        boxId,
        nameEn: (char.nameEn || ''),
        code,
        // 英文名 / 阵营 / 阵营色 / 彩窗色组：用户手动设置 > 远端 JSON > 自动识别
        style: styleOf(char.name, art)
      };
      this.barcodeStyle = this.code39Style(code, 180);
    },

    /* 某一格洗出来的是哪位干员（哪一款） */
    slotChar(i) {
      const st = this.slotState;
      const box = this.curBox;
      if (!st || !box) return null;
      const o = st.order[i];
      if (!o) return null;
      if (typeof o === 'object') {
        const b = o.b ? this.boxes.find(x => x.id === o.b) : box;
        if (!b || typeof o.c !== 'number' || o.c < 0) return null;   // 老存档留下的空位
        const c = b.chars[o.c];
        return c ? { char: c, boxId: b.id, e: o.e || 0 } : null;
      }
      const c = box.chars[o];
      return c ? { char: c, boxId: box.id, e: 0 } : null;
    },

    /* ---------- 用户在盒里挑一抽 ---------- */
    pickSlot(i) {
      if (this.phase !== 'flat') return;
      const st = this.slotState;
      const box = this.curBox;
      if (!st || !box || st.taken[i]) return;

      const hit = this.slotChar(i);
      if (!hit) return;
      const char = hit.char;
      const boxId = hit.boxId;

      // 这一抽从盒里消失，桌上就少一格。
      // 注意：先只在内存里标记，等翻面完成（tapCard）才落盘 ——
      // 用户选了格子却直接关闭（没翻面）时，抽到的结果不能凭空消失，
      // 关闭时 rollbackPendingSlot() 会把这一格还回盒里，可再次抽。
      const taken = st.taken.slice();
      taken[i] = true;
      this.slotState = {
        order: st.order.slice(), taken, opened: true,
        residual: !!st.residual, missing: Number(st.missing) || 0
      };
      this.pickedSlot = i;
      this.phase = 'picking';
      this.hint = '';
      this.prepareCard(char, boxId, hit.e);
      sfx.play('pick');
      uni.vibrateShort && uni.vibrateShort({ success() {} });

      // 那一格抬起来 → 盒子淡出 → 这包被抽到台面中央
      setTimeout(() => {
        // 用户在 280ms 内点了关闭：回滚后不要再把舞台状态改回抽卡中
        if (this.scene !== 'stage' || this.pickedSlot !== i) return;
        this.caseOpen = true;
        this.pouchIn = true;
        this.cardIn = true;
        this.phase = 'pouch';
        this.hint = '向上抽出通行证';
      }, 280);
    },

    /* ---------- 音效开关 ---------- */
    toggleSfx() {
      this.sfxOn = !this.sfxOn;
      sfx.setEnabled(this.sfxOn);
      if (this.sfxOn) sfx.play('pick');   // 开的时候给一声，确认真的响了
    },

    /* ---------- 盒顶撕拉手势（阶段 1） ---------- */
    topDown(e) {
      if (this.phase !== 'case' && this.phase !== 'toptear') return;
      const t = this.pointerOf(e);
      this._tsx = t.x;
      this._tsy = t.y;
      this._tdrag = true;
    },

    topMove(e) {
      if (!this._tdrag) return;
      const t = this.pointerOf(e);
      const dx = t.x - this._tsx;
      const dy = t.y - this._tsy;
      // 必须横向为主，避免上滑误触
      if (this.phase === 'case') {
        if (dx > 6 && Math.abs(dx) > Math.abs(dy) * 1.2) this.phase = 'toptear';
        else return;
      }
      const p = Math.max(0, Math.min(1, dx / 130));
      this.topPull = p;
      // 撕裂声跟着手势走（内部 150ms 节流，拖多快都不会糊成一片）
      if (p > 0.05) sfx.play('rip');
      if (p > 0.18 && !this._tsnap) {
        this._tsnap = true;
        uni.vibrateShort && uni.vibrateShort({ success() {} });
      }
    },

    topUp() {
      if (!this._tdrag) return;
      this._tdrag = false;
      this._tsnap = false;
      // 只点了一下（没横拖）也算撕开，避免卡在盒顶不知道怎么继续
      if (this.phase === 'case') { this.openTop(); return; }
      if (this.phase !== 'toptear') { this.topPull = 0; return; }
      if (this.topPull > 0.34) this.openTop();
      else { this.topPull = 0; this.phase = 'case'; }
    },

    /* 盒顶撕开 → 盒子摊平成平面，停下来等用户自己挑（阶段 2） */
    openTop() {
      this.topPull = 1;
      this.phase = 'opening';
      this.hint = '';
      sfx.play('tear');
      uni.vibrateShort && uni.vibrateShort({ success() {} });

      // 撕条飞出 → 盒盖翻开 + 整体摊平
      setTimeout(() => { this.caseOpen = true; }, 120);
      // 摊平完成：盒内 14 抽全部露出来，交给用户挑（不再自动抽一包）
      setTimeout(() => {
        if (this.phase === 'opening') {
          this.phase = 'flat';
          this.hint = '共 ' + this.total + ' 抽 · 已洗匀 · 点一格';
          if (this.slotState) {
            this.slotState = { order: this.slotState.order.slice(), taken: this.slotState.taken.slice(), opened: true };
            this.persistSlots();
          }
        }
      }, 860);
    },

    /* ---------- 抽卡手势（阶段 3：选中的那一包向上抽出） ---------- */
    pouchDown(e) {
      if (this.phase !== 'pouch') return;
      this._py = this.pointerOf(e).y;
      this._pdrag = true;
    },

    pouchMove(e) {
      if (!this._pdrag) return;
      const t = this.pointerOf(e);
      const dy = t.y - this._py;
      this.ty = Math.max(-470, Math.min(0, dy));
      if (this.ty < -60) {
        this.hint = this.ty < -220 ? '松手 · 抽出' : '继续往上抽';
      } else {
        this.hint = '向上抽出通行证';
      }
    },

    pouchUp() {
      if (!this._pdrag) return;
      this._pdrag = false;
      if (this.ty < -220) this.pullOut();
      else { this.ty = 0; this.hint = '向上抽出通行证'; }
    },

    pullOut() {
      this.phase = 'card';
      this.hint = '点一下 · 看卡面';
      this.cardOut = true;
      this.ty = 0;
      sfx.play('pull');
    },

    tapCard() {
      if (this.phase === 'card') {
        this.phase = 'flipped';
        this.flipped = true;
        this.hint = '';
        const elite = this.card.elite === 2;
        sfx.reveal(elite);
        if (elite) { this.flash = true; setTimeout(() => { this.flash = false; }, 620); }
        this.pushHistory();
        // 翻面动画完成 = 这一抽真正取走，才写入存储并刷新剩余数
        this.persistSlots();
        this.refreshLeft();
        return;
      }
      // 翻开后再点卡：在正面 / 背面之间来回翻（再抽一包走下面的按钮）
      if (this.phase === 'flipped') {
        this.showBack = !this.showBack;
        sfx.play('pick');
      }
    },

    pushHistory(cardArg, silent) {
      const c = cardArg || this.card;
      const d = new Date();
      this.hist.unshift({
        name: c.name,
        elite: c.elite,
        boxId: c.boxId,
        time: (d.getMonth() + 1) + '/' + d.getDate() + ' ' + d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0'),
        // 记录里能回看卡面：图 / 编码 / 市价都存下来，之后数据换了也不影响旧记录
        art: c.art || '',
        code: c.code || '',
        price: c.price == null ? null : c.price,
        nameEn: c.nameEn || ''
      });
      if (this.hist.length > 300) this.hist.length = 300;
      try { uni.setStorageSync(STORE_HIST, this.hist); } catch (e) {}
      // 已登录微信则同步到账号（未登录时为空操作）；一键端盒时批量写完只同步一次
      if (!silent) pushGachaToAccount('gn', this.hist);
    },

    /* 一键端剩余盒：随机顺序取出本盒剩余全部卡，并弹窗按抽取顺序列出 */
    finishRestBox() {
      if (this.selType === 'gift') return;
      this.syncSlots();
      const st = this.slotState;
      if (!st || !Array.isArray(st.order)) return;
      if (this.takenCount < 1) {
        uni.showToast({ title: '至少先抽出一抽才能一键端盒', icon: 'none', duration: 1800 });
        return;
      }
      if (this.remain <= 0) {
        uni.showToast({ title: '这盒已经抽空了', icon: 'none' });
        return;
      }
      const rest = [];
      for (let i = 0; i < st.order.length; i++) if (!st.taken[i]) rest.push(i);
      const orderIdx = shuffle(rest);
      const taken = st.taken.slice();
      const results = [];
      for (let k = 0; k < orderIdx.length; k++) {
        const i = orderIdx[k];
        const hit = this.slotChar(i);
        taken[i] = true;
        if (!hit) continue;
        const pair = artMap[hit.char.name] || [];
        const e1 = pair[0] || '';
        const e2 = pair[1] || '';
        const hasE1 = /_1\.png/i.test(e1);
        const hasE2 = /_2\.png/i.test(e2) && e2 !== e1;
        let elite;
        if (hit.e === 1 || hit.e === 2) elite = hit.e;
        else if (hit.char.noE1) elite = 1;
        else if (hasE1 && !hasE2) elite = 1;
        else if (!hasE1 && hasE2) elite = 2;
        else elite = 1;
        const art = elite === 2 ? (hasE2 ? e2 : (e1 || hit.char.av || '')) : (hasE1 ? e1 : (e2 || hit.char.av || ''));
        const code = 'AK' + String(hit.boxId).replace(/\D/g, '').padStart(3, '0') + (elite === 2 ? 'E2' : 'E1');
        results.push({
          name: hit.char.name,
          elite,
          art,
          price: elite === 2 ? hit.char.p2 : hit.char.p1,
          boxId: hit.boxId,
          nameEn: hit.char.nameEn || '',
          code,
          style: styleOf(hit.char.name, art)
        });
      }
      this.slotState = {
        order: st.order.slice(), taken, opened: true,
        residual: !!st.residual, missing: Number(st.missing) || 0
      };
      this.persistSlots();
      this.refreshLeft();
      for (let k = 0; k < results.length; k++) this.pushHistory(results[k], true);
      try { pushGachaToAccount('gn', this.hist); } catch (e) {}
      if (this.scene === 'stage') this.closeStage();
      this.restResult = results.map((c) => ({ name: c.name, elite: c.elite, code: c.code, art: c.art, price: c.price }));
      this.restOpen = true;
      sfx.play('pick');
    },

    // 登录微信后：把本机抽卡记录与账号记录取并集，本机为空时直接恢复账号里的记录
    async pullAccountHistory() {
      if (!isMpLoggedIn()) return;
      try {
        const r = await syncGachaWithAccount('gn', this.hist);
        if (r && r.ok && r.list && r.changed) {
          this.hist = r.list;
          try { uni.setStorageSync(STORE_HIST, this.hist); } catch (e) {}
        }
      } catch (e) {}
    },

    again() {
      // 同一盒还有剩余 → 直接回到摊平的盒面继续挑，不跳回首页
      if (this.remain > 0) {
        this.resetStage();
        this.scene = 'stage';
        this.phase = 'flat';
        this.caseOpen = true;
        this.topPull = 1;
        this.hint = '还剩 ' + this.remain + ' 抽 · 点一格';
        return;
      }
      this.closeStage();
      uni.showToast({ title: '这大盒抽空了 · 开个新盒', icon: 'none' });
    },

    /* 整盒抽完：回首页并直接开一盒新的（款重新洗） */
    finishBox() {
      this.closeStage();
      this.resetBox();
    },

    closeStage() {
      // 选了格子还没翻面就关闭：把这一格还回盒里，结果不丢、可以重新抽
      if (this.pickedSlot >= 0 && this.phase !== 'flipped') this.rollbackPendingSlot();
      this.scene = 'home';
      this.resetStage();
    },

    /* 撤销「已选但未翻面」的那一格：还原内存与存档，盒子保持原样 */
    rollbackPendingSlot() {
      const st = this.slotState;
      const i = this.pickedSlot;
      if (!st || i < 0 || !st.taken || !st.taken[i]) return;
      const taken = st.taken.slice();
      taken[i] = false;
      this.slotState = {
        order: st.order.slice(),
        taken,
        opened: !!st.opened,
        residual: !!st.residual,
        missing: Number(st.missing) || 0
      };
      try { this.persistSlots(); } catch (e) {}
      this.pickedSlot = -1;
      this.refreshLeft();
    },

    resetStage() {
      this.phase = 'case';
      this.topPull = 0;
      this.caseOpen = false;
      this.pouchIn = false;
      this.cardIn = false;
      this.cardOut = false;
      this.flipped = false;
      this.pull = 0;
      this.ty = 0;
      this.pickedSlot = -1;
      this.showBack = false;
      this.hint = '';
      this.flash = false;
    },

    /* ---------- 资源预载 ---------- */
    togglePre(key) {
      const patch = {};
      patch[key] = !this.preCfg[key];
      this.preCfg = preload.setConfig(patch);
      this.refreshPreNote();
      // 刚打开某一项、且这一盒还没预载过 → 立刻补一次，别让用户再点一遍
      if (patch[key] && !this.preRunning) this.startPreload(true);
    },

    /* manual=false 是进页面自动跑：不弹「已预载」提示，也不打断用户 */
    startPreload(manual) {
      if (this.preRunning) return;
      if (!preload.anyEnabled(this.preCfg)) {
        if (manual) uni.showToast({ title: '三类都关着，没有要预载的', icon: 'none' });
        return;
      }
      const token = { cancelled: false };
      this.preToken = token;
      this.preRunning = true;
      this.preDone = 0;
      this.preTotal = 0;
      this.preLabel = '准备中';
      this.preNote = '正在预载…';

      const arts = this.preCfg.img ? this.boxArts : [];
      preload.runPreload({
        arts,
        key: this.preKey,
        token,
        onProgress: (p) => {
          this.preLabel = p.label || this.preLabel;
          if (p.phase === 'img') {
            this.preDone = p.done;
            this.preTotal = p.total;
          }
          this.preNote = this.preLabel + ' ' + (p.phase === 'img' ? p.done + '/' + p.total : '完成');
        }
      }).then((r) => {
        this.preRunning = false;
        this.preToken = null;
        this.preState = preload.getState();
        if (r.cancelled) {
          this.preNote = '已停止预载 · 抽卡仍然可用，只是翻卡要等图';
          return;
        }
        const bits = [];
        if (r.imgsTotal) bits.push('立绘 ' + r.imgs + '/' + r.imgsTotal);
        if (this.preCfg.audio) bits.push('音效已就绪');
        if (r.style) bits.push('卡面样式已更新');
        this.preNote = bits.length ? ('已预载 · ' + bits.join(' · ')) : '已预载完成';
        if (manual) uni.showToast({ title: '预载完成', icon: 'none' });
      }).catch(() => {
        this.preRunning = false;
        this.preToken = null;
        this.preNote = '预载失败 · 不影响抽卡，可稍后重试';
      });
    },

    stopPreload() {
      if (this.preToken) this.preToken.cancelled = true;
      this.preRunning = false;
      this.preNote = '已停止预载';
    },

    /* 首页那行小字：分「已就绪 / 待预载 / 全关」三种状态 */
    refreshPreNote() {
      if (this.preRunning) return;
      const st = this.preState || preload.getState();
      const cfg = this.preCfg || preload.getConfig();
      if (!preload.anyEnabled(cfg)) {
        this.preNote = '三类都关着。不预载也能抽，只是翻面要等图、音效会晚一点。';
        return;
      }
      if (this.preKey && preload.artsReadyFor(this.preKey)) {
        const at = st.at ? new Date(st.at) : null;
        const when = at ? (at.getMonth() + 1) + '/' + at.getDate() + ' ' + at.getHours() + ':' + String(at.getMinutes()).padStart(2, '0') : '';
        this.preNote = '本盒立绘已预载 ' + st.imgs + ' 张' + (when ? ' · ' + when : '') + ' · 换盒号需要重新预载';
        return;
      }
      this.preNote = '预载本盒立绘（约 2~3MB）、音效与卡面样式，翻面不用等加载。换盒号后需重新预载。';
    },

    /* ---------- 单领 / 赠品：直接观赏 ---------- */
    openGiftView() {
      if (!this.giftPool.length) {
        uni.showToast({ title: '这一盒没有卡面数据', icon: 'none' });
        return;
      }
      this.giftIdx = -1;
      this.giftBack = false;
      this.scene = 'gift';
      markDailyTask('gacha_try');
    },

    closeGift() {
      this.giftIdx = -1;
      this.giftBack = false;
      this.scene = 'home';
    },

    pickGift(i) {
      this.giftIdx = i;
      this.giftBack = false;
    },

    giftPrev() {
      if (this.giftIdx > 0) { this.giftIdx--; this.giftBack = false; }
    },

    giftNext() {
      if (this.giftIdx < this.giftPool.length - 1) { this.giftIdx++; this.giftBack = false; }
    },

    /* 网格里每张卡的色块：精一纯色，精二彩窗（只看一眼也要分得出精一精二） */
    giftCellSlug(g) {
      const s = (g && g.style) || {};
      const base = s.color || '#2a2f38';
      if (g && g.elite === 2) {
        return { background: base, backgroundImage: windowGradient(s.window) };
      }
      return { background: base };
    },

    /* 卡面样式反馈：带上盒号与干员名，反馈页会自动切到「数据问题」并预填 */
    openStyleFeedbackOf(name) {
      const boxId = (this.viewCard && this.viewCard.boxId) || (this.card && this.card.boxId) || '';
      this.jumpFeedback(boxId, name);
    },

    openStyleFeedback() {
      this.jumpFeedback(this.card.boxId || '', this.card.name || '');
    },

    jumpFeedback(boxId, name) {
      markDailyTask('feedback_try');
      try {
        if (boxId) uni.setStorageSync('feedbackBoxId', boxId);
        if (name) uni.setStorageSync('feedbackCharName', name);
      } catch (e) {}
      const q = [];
      if (boxId) q.push('boxId=' + encodeURIComponent(boxId));
      q.push('type=style');
      if (name) q.push('char=' + encodeURIComponent(name));
      uni.navigateTo({
        url: '/pages/box_feedback_new/box_feedback_new?' + q.join('&'),
        fail() {
          uni.showToast({ title: '打不开反馈页', icon: 'none' });
        }
      });
    },

    goBack() {
      uni.navigateBack({ fail() { uni.switchTab({ url: '/pages/index/index' }); } });
    },

    /* 开源协议与素材来源：卡面版式借了 akmt-vector-studio，立绘来自 PRTS，
       这两项都要在这里写清楚授权范围 */
    openLicenses() {
      uni.navigateTo({
        url: '/packageA/licenses/licenses',
        fail() { uni.showToast({ title: '打不开协议页', icon: 'none' }); }
      });
    },

    /* 联动 / 音律联觉：转去稳定版 */
    goStable() {
      uni.navigateTo({
        url: '/packageB/pages/gacha_simulated/gacha_simulated?from=gacha_next',
        fail() {
          uni.showToast({ title: '没打开稳定版，请从工具列表进入', icon: 'none' });
        }
      });
    },

    openHistory() {
      try {
        const h = uni.getStorageSync(STORE_HIST);
        if (Array.isArray(h)) this.hist = h;
      } catch (e) {}
      this.sheetHist = true;
    },

    /* ---------- 记录：回看卡面 ---------- */
    openCard(i) {
      if (i < 0 || i >= this.hist.length) return;
      this.viewIdx = i;
      this.viewBack = false;
    },

    closeCard() {
      /* 预览是「从别的页跳进来看一眼」，关掉就该回去，而不是停在一个空抽卡页 */
      if (this.previewOn) {
        this.previewOn = false;
        uni.navigateBack({ fail() {} });
        return;
      }
      this.viewIdx = -1;
      this.viewBack = false;
    },

    /* ---------- 单张卡面预览（盒详情 → 通行证卡面） ----------
       参数：char（必填）、box（盒号，仅用于卡面编号）、elite（1/2，默认精一）。
       这里只写预览字段，绝不碰 deck / slotState / hist —— 看卡面不算抽卡。 */
    /* 有立绘素材的干员才进预览名单 */
    hasPreviewArt(name) {
      const n = String(name || '').trim();
      if (!n) return false;
      return !!(this.artOf(n, 1) || this.artOf(n, 2));
    },

    /* 预览入口：
       · 单角色：?preview=1&char=干员名&box=盒号（同一盒内的其他干员可左右切换）
       · 本盒卡面：?preview=1&roster=1&box=盒号（进来自动落到盒内第一位可预览干员） */
    applyPreviewQuery(opt) {
      let ch = String(opt.char || '');
      let box = String(opt.box || '');
      try { ch = decodeURIComponent(ch); } catch (e) {}
      try { box = decodeURIComponent(box); } catch (e) {}
      ch = ch.trim();
      box = box.trim();
      const roster = String(opt.roster || '') === '1' || String(opt.all || '') === '1';
      if (!ch && !(roster && box)) return false;
      this.previewName = ch;
      this.previewBoxId = box;
      this.previewElite = String(opt.elite || '') === '2' ? 2 : 1;
      this.previewOn = true;
      // 「去抽一发」要落到同一盒：先选好，等 loadData 完就能直接 draw()
      if (box) this.selBoxId = box;
      uni.setNavigationBarTitle({ title: '通行证卡面' });
      /* 没有立绘素材的干员只能画出色块 + 英文名，提前说一声，别让人以为页面坏了 */
      if (ch && !this.artOf(ch, this.previewElite)) {
        uni.showToast({ title: '这位干员暂无立绘素材', icon: 'none' });
      }
      return true;
    },

    /* 预览卡的编号：和抽到时同一套规则 AK + 盒号数字 + E1/E2 */
    previewCodeOf(elite) {
      const digits = String(this.previewBoxId || '').replace(/\D/g, '').padStart(3, '0');
      return 'AK' + digits + (elite === 2 ? 'E2' : 'E1');
    },

    setPreviewElite(n) {
      if (n === 2 && !this.previewE2Art) return;
      this.previewElite = n === 2 ? 2 : 1;
    },

    /* 预览入口落位：盒号缺失时按干员找第一个可预览盒；本盒卡面入口则挑第一位可预览干员。
       整盒都没有可预览干员时提示并退回上一页，不留在空卡面上。 */
    ensurePreviewBox() {
      if (!this.previewBoxId && this.previewName) {
        const hit = this.boxes.find(b => (b.type === 'normal' || b.type === 'cooperation')
          && b.chars.some(c => c.name === this.previewName));
        if (hit) this.previewBoxId = hit.id;
      }
      const list = this.previewTargets;
      if (!list.length) {
        uni.showToast({ title: '该盒暂无可预览的通行证卡面', icon: 'none' });
        this.previewOn = false;
        setTimeout(() => { uni.navigateBack({ fail() {} }); }, 600);
        return;
      }
      if (!this.previewName || list.indexOf(this.previewName) < 0) {
        this.previewName = list[0];
        this.previewElite = 1;
      }
    },
    // 切到盒内另一位干员：新干员没有精二立绘时自动退回精一
    pickPreviewChar(name) {
      const n = String(name || '').trim();
      if (!n || n === this.previewName) return;
      this.previewName = n;
      if (this.previewElite === 2 && !this.previewE2Art) this.previewElite = 1;
    },
    previewPrev() {
      const list = this.previewTargets;
      const i = list.indexOf(this.previewName);
      if (i > 0) this.pickPreviewChar(list[i - 1]);
    },
    previewNext() {
      const list = this.previewTargets;
      const i = list.indexOf(this.previewName);
      if (i >= 0 && i < list.length - 1) this.pickPreviewChar(list[i + 1]);
    },

    /* 预览页底部的「去抽一发」：退出预览，回到同一盒的正常抽卡流程 */
    goDrawFromPreview() {
      this.previewOn = false;
      this.viewIdx = -1;
      const box = this.boxes.find(b => b.id === this.previewBoxId);
      if (!box) {
        uni.showToast({ title: '盒号数据还没加载好，稍后再点', icon: 'none' });
        return;
      }
      this.selType = box.type;
      this.selBoxId = box.id;
      this.refreshLeft();   // 预览时跳过了这一步，进牌桌前补上，盒列表的「剩 N」才对
      this.syncDeck();
      this.saveSel();
      if (!this.curBox || this.curBox.id !== box.id) {
        uni.showToast({ title: '这一盒暂时进不去，请从列表里选', icon: 'none' });
        return;
      }
      /* 单领/赠品没有盲抽，进去是「直接观赏」；常规盒才进盒挑格子 */
      if (this.isGift) { this.openGiftView(); return; }
      this.draw();
    },

    /* 老记录没存卡的图时，按名字 + 精一/精二从本地卡表里补一张 */
    artOf(name, elite) {
      const pair = artMap[name] || [];
      const e1 = pair[0] || '';
      const e2 = pair[1] || '';
      const hasE1 = /_1\.png/i.test(e1);
      const hasE2 = /_2\.png/i.test(e2) && e2 !== e1;
      if (elite === 2) return hasE2 ? e2 : (e1 || '');
      return hasE1 ? e1 : (e2 || '');
    },

    /* 记录里的卡面也要有条码：按存下来的编码现场画 */
    barcodeStyleFor(code) {
      return code ? this.code39Style(code, 180) : {};
    }
  }
};
</script>

<style>
@import './gacha-next.css';
</style>
