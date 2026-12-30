<template>
  <view :class="['scan-page', 'theme-' + themeMode]">

        <!-- 内测提示横幅 -->
    <view class="beta-banner" v-if="showBetaBanner">
      <view class="beta-icon"><ak-icon name="flask" size="32" /></view>
      <text class="beta-text">该功能尚在内测阶段，数据暂时不全，欢迎各位博士们通过站内反馈补充~</text>
      <view class="beta-close" @click="showBetaBanner = false"><ak-icon name="close" size="32" /></view>
    </view>

    <!-- 扫描区域 -->
    <view class="scan-section">
      <view class="scan-card">
        <image class="scan-icon-img" src="/static/scan-barcode.png" mode="aspectFit"></image>
        <text class="scan-title">扫描条形码</text>
        <text class="scan-desc">对准通行证包装盒上的条形码</text>
        <view class="scan-btn" @click="startScan">
          <text class="btn-text">{{ isScanning ? '扫描中...' : '开始扫描' }}</text>
        </view>
        <view class="manual-input" @click="showManualInput">
          <text class="manual-text">手动输入条码</text>
        </view>
      </view>
    </view>

    <!-- 调试信息 -->
    <view class="debug-info">
      <text class="debug-text">{{ debugInfo }}</text>
    </view>

    <!-- 扫描结果 - 识别成功 -->
    <view class="result-section" v-if="scanResult.show && scanResult.found">
      <view class="result-card found">
        <view class="result-header">
          <text class="result-title">识别成功</text>
          <text class="feedback-link" @click="goToFeedback">
            结果与实际不符？点我去反馈~
          </text>
        </view>
        
        <view class="result-body">
          <text class="barcode-text">条码: {{ scanResult.barcode }}</text>
          <view class="box-info">
            <text class="box-id">盒号 {{ scanResult.boxId }}</text>
            <text class="box-name" v-if="scanResult.boxName">{{ scanResult.boxName }}</text>
          </view>
        </view>

        <!-- 角色卡片列表 -->
        <view class="characters-section" v-if="scanResult.characters && scanResult.characters.length > 0">
          <view class="section-title-row">
            <text class="section-title">盒内角色</text>
            <text class="character-count">{{ scanResult.characters.length }} 位干员</text>
          </view>
          <view class="characters-grid">
            <view 
              v-for="(char, index) in scanResult.characters" 
              :key="index"
              class="character-card"
              @click="goToCharacterDetail(char)"
            >
              <view class="character-avatar-wrap">
                <image 
                  class="character-avatar" 
                  :src="imgSrc(pAvatar(char)) || '/static/default-avatar.png'" 
                  mode="aspectFit"
                  @error="onCharacterImageError(index)"
                ></image>
                <image 
                  v-if="char.hotcharacter" 
                  class="hot-icon" 
                  src="/static/hot.png" 
                  mode="aspectFit"
                ></image>
              </view>
              <view class="character-info">
                <text class="character-name">{{ char.name }}</text>
                <text v-if="char.nolyELITE1" class="elite-tag">仅精一</text>
              </view>
            </view>
          </view>
        </view>

        <view class="result-actions">
          <view class="action-btn primary" @click="goToBox">
            <text>查看盒详情</text>
          </view>
          <view class="action-btn highlight" @click="goToCardShare">
            <view class="ak-inline"><ak-icon name="shop" size="32" tone="white" /><text>去展柜点亮</text></view>
          </view>
          <view class="action-btn" @click="clearResult">
            <text>继续扫描</text>
          </view>
        </view>
      </view>
    </view>

    <!-- 扫描结果 - 未收录 -->
    <view class="result-section" v-if="scanResult.show && !scanResult.found">
      <view class="result-card not-found">
        <view class="result-header">
          <text class="result-title">未收录</text>
        </view>
        
        <view class="result-body">
          <text class="barcode-text">条码: {{ scanResult.barcode }}</text>
          <text class="not-found-tip">该条码暂未收录，请通过站内反馈补充</text>
        </view>

        <view class="result-actions">
          <view class="action-btn primary" @click="goToFeedback">
            <text>去反馈</text>
          </view>
          <view class="action-btn warning" @click="forceRefreshData">
            <text>刷新数据</text>
          </view>
          <view class="action-btn" @click="clearResult">
            <text>继续扫描</text>
          </view>
        </view>
      </view>
    </view>

    <!-- 最近扫描记录 -->
    <view class="history-section" v-if="scanHistory.length > 0 && !scanResult.show">
      <view class="section-header">
        <text class="section-title">最近扫描</text>
        <text class="clear-btn" @click="clearHistory">清空</text>
      </view>
      <view class="history-list">
        <view
          v-for="(item, index) in scanHistory"
          :key="index"
          class="history-item"
          @click="handleBarcode(item.barcode)"
        >
          <view class="history-main">
            <text class="history-barcode">{{ item.barcode }}</text>
            <text class="history-box" v-if="item.boxId">盒号 {{ item.boxId }}</text>
            <text class="history-box unknown" v-else>未收录</text>
          </view>
          <text class="history-time">{{ formatTime(item.time) }}</text>
        </view>
      </view>
    </view>

    <!-- 底部链接 -->
    <view class="bottom-links">
      <view class="bottom-link" @click="goToIncompleteList"><ak-icon name="clipboard" size="30" /><text>数据不全盒号列表</text></view>
      <view class="bottom-link" @click="goToGuide"><ak-icon name="search" size="30" /><text>通行证鉴假指南</text></view>
    </view>

    <!-- 手动输入弹窗 -->
    <view class="modal-mask" v-if="showInputModal" @click="closeModal">
      <view class="modal-content" @click.stop>
        <view class="modal-header">
          <text class="modal-title">手动输入条码</text>
          <view class="modal-close" @click="closeModal"><ak-icon name="close" size="32" /></view>
        </view>
        <view class="modal-body">
          <view class="barcode-input-row">
            <input
              class="barcode-input"
              v-model="manualBarcode"
              placeholder="请输入13位条形码"
              type="number"
              maxlength="13"
            />
            <!-- 输入框最右侧的扫码键：不想手敲就直接调相机，扫完回填并查询 -->
            <view class="barcode-scan-btn" @click="scanIntoInput">
              <!-- 扫码图标用 CSS 画（四角取景框 + 扫描线），不依赖图片资源 -->
              <view class="scan-frame">
                <view class="corner tl"></view>
                <view class="corner tr"></view>
                <view class="corner bl"></view>
                <view class="corner br"></view>
                <view class="scan-line"></view>
              </view>
              <text class="barcode-scan-text">扫描</text>
            </view>
          </view>
          <text class="input-hint">例如：6977427180407</text>
        </view>
        <view class="modal-footer">
          <view class="modal-btn cancel" @click="closeModal">取消</view>
          <view class="modal-btn confirm" @click="confirmManualInput">确定</view>
        </view>
      </view>
    </view>

    <ak-music-bar />
  </view>
</template>

<script>
  import errorLog from "@/utils/errorLog.js";
  import avatarMixin from "@/utils/avatarMixin.js";
  import { boxCtx } from "@/utils/avatarPref.js";
import { markDailyTask } from "@/utils/dailyTask.js";
import { fmtMonthDayTime } from "@/utils/format.js";
import { askBarcodeSubmit } from "@/utils/feedbackSubmit.js";
  import { fetchSelfHosted } from "@/utils/knowCloudProxy.js";
import { loadBoxes } from "@/utils/boxLoader.js";
import { isMpLoggedIn, syncScanHistoryWithAccount, pushScanHistoryToAccount } from "@/utils/mpAccount.js";
  export default {

    mixins: [avatarMixin],

    data() {
      return {
        themeMode: 'simple',
        isScanning: false,
        showInputModal: false,
        showBetaBanner: true,
        manualBarcode: '',
        scanHistory: [],
        arknightsData: [],
        barcodeMap: {},
        debugInfo: '',
        scanResult: {
          show: false,
          found: false,
          barcode: '',
          boxId: '',
          boxName: '',
          boxData: null,
          characters: []
        },
        // 隐私协议（官方API）
        showPrivacyModal: false,
        privacyAgreed: true, // 默认true，通过API检查后再更新
        pendingScan: false,
        // 手动输入弹窗里点「扫描」时挂起的请求（等隐私授权回调后再执行）
        pendingInputScan: false
      }
    },

    onLoad() {
      this.loadThemeSetting();
      this.loadScanHistory();
      this.loadDataWithAutoUpdate();  // 包含下载+建表，只跑一次
      this.checkPrivacyAgreement();   // 检查隐私协议
    },

    onShow() {
      this.refreshAvatarPref();
      // 仅刷新调试信息，不重复下载
      this.refreshDebugInfo();
      // 登录微信时把扫码历史与账号合并（未登录直接跳过）
      this.syncAccountScanHistory();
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
          const theme = uni.getStorageSync('themeMode');
          if (theme && ['simple', 'ak', 'ark', 'jieyuan', 'liquid', 'liquidDark'].includes(theme)) {
            this.themeMode = theme;
          }
        } catch (e) {
        	this.logError(e);
        	
        }
      },

      async loadDataWithAutoUpdate() {
        const localData = uni.getStorageSync('arknightsData');
        console.log('[本地缓存] 盒数:', localData ? localData.length : 0);
        if (localData && Array.isArray(localData) && localData.length > 0) {
          this.arknightsData = localData;
          this.buildBarcodeMap();
          console.log('从本地加载数据:', localData.length, '盒，条码:', Object.keys(this.barcodeMap).length, '条');
          this.refreshDebugInfo();
          // 已有本地数据时后台静默更新，不阻塞
          this.silentCheckUpdate().catch(e => this.logError(e));
          return;
        }

        // 无本地数据：先加载提示，尝试拉取；仍无则弹窗引导回首页
        uni.showLoading({ title: '正在检查数据...', mask: true });
        try {
          await this.silentCheckUpdate();
        } catch (e) {
          this.logError(e);
        } finally {
          uni.hideLoading();
        }
        this.refreshDebugInfo();
        if (!this.arknightsData || !this.arknightsData.length) {
          this.promptDownloadData();
        }
      },

      // 无数据引导：确认后 reLaunch 回首页并高亮「更新干员数据」
      promptDownloadData() {
        uni.showModal({
          title: '需要先下载数据',
          content: '尚未检测到干员数据，请先到首页点击「更新干员数据」完成下载',
          confirmText: '去首页',
          cancelText: '取消',
          showCancel: true,
          success: (res) => {
            if (!res.confirm) return;
            try { uni.setStorageSync('needHighlight', true); } catch (storageErr) { this.logError(storageErr); }
            // 始终 reLaunch，避免页面栈异常导致回不去首页
            uni.reLaunch({ url: '/pages/index/index' });
          }
        });
      },
      
      async silentCheckUpdate() {
        try {
          // 直接从 gitcode main 分支下载，绕过知晓云可能的 401 问题
          const data = await this.downloadFromGitcode();
          if (data) {
            const localVersion = uni.getStorageSync('dataVersion');
            const localCount = this.arknightsData.length;
            // 调试：统计远程唯一 barcode 数（与 buildBarcodeMap 一致的去重逻辑）
            const remoteUnique = new Set();
            for (const box of (data || [])) {
              for (const bc of (box.barcodes || [])) {
                if (bc) remoteUnique.add(String(bc).trim().replace(/\s+/g, ''));
              }
              if (box.barcode && typeof box.barcode === 'string') {
                remoteUnique.add(box.barcode.trim().replace(/\s+/g, ''));
              }
            }
            const remoteUniqueCount = remoteUnique.size;
            const localMapSize = Object.keys(this.barcodeMap || {}).length;
            console.log('[silentUpdate] 本地 unique:', localMapSize, '远程 unique:', remoteUniqueCount);
            // 调试：本地数据严重异常（重复太多）也触发更新
            const abnormalLocal = localMapSize > 0 && localMapSize < 100;  // 如 85 条对应老旧数据
            if (!localVersion || localCount === 0 || localMapSize !== remoteUniqueCount || abnormalLocal) {
              console.log('[silentUpdate] 检测到差异或异常，强制更新 → 写入 storage');
              uni.setStorageSync('arknightsData', data);
              uni.setStorageSync('dataVersion', 'gitcode-main');
              uni.setStorageSync('dataUrl', 'https://arknightsauthorizationseriesdata-editor.pages.dev/api/box-data/records?all=1');
              this.arknightsData = data;
              this.buildBarcodeMap();
              this.refreshDebugInfo();
            } else {
              console.log('[silentUpdate] 本地与远程一致，跳过');
            }
          }
        } catch (e) {
        	this.logError(e);
          console.error('静默检查更新失败:', e);
        }
      },

      refreshDebugInfo() {
        try {
          const v = uni.getStorageSync('dataVersion') || '?';
          const url = uni.getStorageSync('dataUrl') || '?';
          const shortUrl = url.replace('https://', '').substring(0, 60);
          this.debugInfo = `v${v} | 盒:${this.arknightsData.length} | 条码:${Object.keys(this.barcodeMap).length} | ${shortUrl}`;
        } catch (e) {
        	this.logError(e);
        	
        }
      },

      // 强制刷新数据（用于扫描未收录后）
      async forceRefreshData() {
        let loading = false;
        const closeLoading = () => {
          if (!loading) return;
          loading = false;
          uni.hideLoading();
        };
        try {
          uni.showLoading({ title: '更新数据中...' });
          loading = true;
          // 直接从 gitcode main 分支下载，绕过知晓云可能的 401 问题
          const data = await this.downloadFromGitcode();
          if (data) {
            // 1. 保存到 storage
            uni.setStorageSync('arknightsData', data);
            uni.setStorageSync('dataVersion', 'gitcode-main');
            uni.setStorageSync('dataUrl', 'https://arknightsauthorizationseriesdata-editor.pages.dev/api/box-data/records?all=1');
            // 2. 更新内存数据
            this.arknightsData = data;
            // 3. 构建映射表
            this.buildBarcodeMap();
            this.refreshDebugInfo();
            // 4. 调试日志
            console.log('[刷新后] 盒数:', this.arknightsData.length, '条码数:', Object.keys(this.barcodeMap).length);
            const target = '6975194631900';
            const has = !!this.barcodeMap[target];
            console.log('[刷新后] 包含', target, ':', has);
            closeLoading();
            uni.showToast({ title: '数据已更新', icon: 'success' });
          } else {
            throw new Error('gitcode 下载失败');
          }
        } catch (e) {
        	this.logError(e);
          console.error('强制刷新数据失败:', e);
          closeLoading();
          uni.showToast({ title: '更新失败', icon: 'none' });
        }
      },
      
      // 取整包数据：统一走 boxLoader（本地缓存 → 自建接口 → 兜底）
      // 名称沿用 downloadFromGitcode，调用点不用改；实际已不再直连 raw.githubusercontent。
      async downloadFromGitcode() {
        try {
          const r = await loadBoxes();
          if (r && Array.isArray(r.data) && r.data.length) return r.data;
        } catch (e) {
        	this.logError(e);
          console.error('[box] 下载失败:', e);
        }
        return null;
      },
      
      buildBarcodeMap() {
        const map = {};
        let boxCount = 0;
        let multipleBarcodesCount = 0;
        for (const box of this.arknightsData) {
          boxCount++;
          const boxId = box.Box_id;

          const barcodes = box.barcodes || [];
          if (barcodes.length > 1) multipleBarcodesCount++;
          for (const bc of barcodes) {
            if (bc) {
              const cleanBc = String(bc).trim().replace(/\s+/g, '');
              if (cleanBc) {
                map[cleanBc] = {
                  boxId: boxId,
                  boxName: box.Box_name || '',
                  boxData: box
                };
              }
            }
          }

          const singleBarcode = box.barcode;
          if (singleBarcode && typeof singleBarcode === 'string') {
            const cleanSingle = singleBarcode.trim().replace(/\s+/g, '');
            if (cleanSingle) {
              map[cleanSingle] = {
                boxId: boxId,
                boxName: box.Box_name || '',
                boxData: box
              };
            }
          }
        }
        this.barcodeMap = map;
        const keys = Object.keys(map);
        console.log('[buildBarcodeMap] 处理了', boxCount, '盒，映射表:', keys.length, '条，多条码盒:', multipleBarcodesCount);
        // 调试：打印 697519463 开头的所有条码（仅在开发模式）
        const debugKeys = keys.filter(k => k.startsWith('697519463'));
        console.log('[debug] 697519463 开头的条码:', debugKeys.length, '条');
        if (debugKeys.includes('6975194631900')) {
          console.log('[debug] ✅ 找到 6975194631900');
        } else {
          console.log('[debug] ❌ 未找到 6975194631900');
        }
      },

      // 清理扫描结果字符串
      cleanBarcode(barcode) {
        if (!barcode) return '';
        return String(barcode).trim().replace(/\s+/g, '');
      },

      loadScanHistory() {
        try {
          const history = uni.getStorageSync('barcodeScanHistory');
          if (history && Array.isArray(history)) {
            this.scanHistory = history.slice(0, 20);
          }
        } catch (e) {
        	this.logError(e);
        	
        }
      },

      saveScanHistory() {
        try {
          uni.setStorageSync('barcodeScanHistory', this.scanHistory.slice(0, 20));
          // 已登录微信则同步到账号（未登录时为空操作）
          pushScanHistoryToAccount(this.scanHistory);
        } catch (e) {
        	this.logError(e);
        	
        }
      },

      // 登录微信后：把本机扫码历史与账号记录合并（未登录直接跳过）
      async syncAccountScanHistory() {
        if (!isMpLoggedIn()) return;
        try {
          const r = await syncScanHistoryWithAccount(this.scanHistory);
          if (r && r.ok && r.list && r.changed) {
            this.scanHistory = r.list;
            try { uni.setStorageSync('barcodeScanHistory', this.scanHistory.slice(0, 20)); } catch (e) {}
          }
        } catch (e) {
          this.logError(e, 'scan_barcode.syncAccountScanHistory');
        }
      },

      // 检查隐私协议（使用官方API）
      checkPrivacyAgreement() {
        // #ifdef MP-WEIXIN
        if (wx.getPrivacySetting) {
          wx.getPrivacySetting({
            success: (res) => {
              console.log('[隐私协议] 状态:', res);
              // needAuthorization: true 表示需要用户同意隐私协议
              this.privacyAgreed = !res.needAuthorization;
            },
            fail: (err) => {
              console.error('[隐私协议] 获取失败:', err);
              this.privacyAgreed = false;
            }
          });
        }
        // #endif
      },

      // 显示隐私协议弹窗（调用官方 API 强制弹窗）
      showPrivacyDialog() {
        if (typeof wx !== 'undefined' && wx.requirePrivacyAuthorize) {
          wx.requirePrivacyAuthorize({
            success: () => { this.onPrivacyConfirm(); },
            fail: () => { this.onPrivacyCancel(); }
          });
        } else {
          this.onPrivacyConfirm();
        }
      },

      // 同意隐私协议（官方按钮回调）
      onPrivacyConfirm() {
        console.log('[隐私协议] 用户已同意');
        this.privacyAgreed = true;
        this.showPrivacyModal = false;
        // 如果之前有挂起的扫描请求，继续执行
        if (this.pendingScan) {
          this.pendingScan = false;
          this.doStartScan();
        }
        // 弹窗里的「扫描」键挂起的请求
        if (this.pendingInputScan) {
          this.pendingInputScan = false;
          this.scanIntoInput();
        }
      },

      // 拒绝隐私协议
      onPrivacyCancel() {
        this.showPrivacyModal = false;
        this.pendingScan = false;
        this.pendingInputScan = false;
        uni.showToast({ title: '需要同意隐私协议才能使用扫描功能', icon: 'none' });
      },

      // 开始扫描（带隐私检查）
      startScan() {
        // #ifdef MP-WEIXIN
        // 检查是否需要隐私授权
        if (wx.getPrivacySetting) {
          wx.getPrivacySetting({
            success: (res) => {
              if (res.needAuthorization) {
                // 需要用户同意隐私协议
                this.pendingScan = true;
                this.showPrivacyDialog();
              } else {
                // 已同意，直接扫描
                this.doStartScan();
              }
            },
            fail: () => {
              // API调用失败，尝试直接扫描
              this.doStartScan();
            }
          });
        } else {
          // 不支持隐私API，直接扫描
          this.doStartScan();
        }
        // #endif
        // #ifndef MP-WEIXIN
        this.doStartScan();
        // #endif
      },

      // 实际开始扫描
      doStartScan() {
        if (this.isScanning) return;
        this.isScanning = true;

        uni.scanCode({
          scanType: ['barCode'],
          success: (res) => {
            console.log('扫描结果:', res);
            const barcode = this.cleanBarcode(res.result);
            if (barcode) {
              this.handleBarcode(barcode);
            }
          },
          fail: (err) => {
            console.error('扫描失败:', err);
            if (err.errMsg && !err.errMsg.includes('cancel')) {
              uni.showToast({ title: '扫描失败', icon: 'none' });
            }
          },
          complete: () => {
            this.isScanning = false;
          }
        });
      },

      // 从盒数据中提取角色列表
      extractCharacters(boxData) {
        if (!boxData) return [];
        
        const characters = [];
        for (let i = 1; i <= 10; i++) {
          const charKey = 'character' + i;
          const charData = boxData[charKey];
          
          if (charData) {
            if (typeof charData === 'object' && charData.name) {
              characters.push({
                name: charData.name,
                imageUrl: charData.imageUrl || '',
                avatar: charData.avatar || charData.imageUrl || '',
                hotcharacter: charData.hotcharacter || false,
                nolyELITE1: charData.nolyELITE1 || false,
                market_price: charData.market_price || null,
                _avatarCtx: boxCtx(boxData)
              });
            } else if (typeof charData === 'string' && charData.trim()) {
              characters.push({
                name: charData,
                imageUrl: '',
                avatar: '',
                hotcharacter: false,
                nolyELITE1: false,
                market_price: null
              });
            }
          }
        }
        return characters;
      },

      handleBarcode(barcode) {
        const existingIndex = this.scanHistory.findIndex(h => h.barcode === barcode);
        if (existingIndex >= 0) {
          this.scanHistory.splice(existingIndex, 1);
        }
        
        const boxInfo = this.barcodeMap[barcode];
        const found = !!boxInfo;
        
        this.scanHistory.unshift({
          barcode: barcode,
          boxId: boxInfo ? boxInfo.boxId : null,
          time: Date.now()
        });
        this.saveScanHistory();

        // 提取角色列表
        const characters = found && boxInfo.boxData ? this.extractCharacters(boxInfo.boxData) : [];
        // 每日任务打点
        if (found) markDailyTask('scan_try');

        this.scanResult = {
          show: true,
          found: found,
          barcode: barcode,
          boxId: boxInfo ? boxInfo.boxId : '',
          boxName: boxInfo ? boxInfo.boxName : '',
          boxData: boxInfo ? boxInfo.boxData : null,
          characters: characters
        };
      },

      clearResult() {
        this.scanResult = {
          show: false,
          found: false,
          barcode: '',
          boxId: '',
          boxName: '',
          boxData: null,
          characters: []
        };
      },

      goToBox() {
        const boxId = this.scanResult.boxId;
        if (!boxId) return;
        
        uni.setStorageSync('scannedBoxId', boxId);
        
        uni.navigateTo({
          url: '/pages/Search/Search'
        });
      },

      // 跳转到展柜并高亮该盒
      goToCardShare() {
        const boxId = this.scanResult.boxId;
        if (!boxId) return;
        
        uni.setStorageSync('highlightBoxId', boxId);
        
        uni.navigateTo({
          url: '/package_card/card_share/card_share'
        });
      },

      // 跳转到数据不全列表
      goToIncompleteList() {
        uni.navigateTo({
          url: '/pages/incomplete_list/incomplete_list'
        });
      },

      // 跳转到鉴假指南
      goToGuide() {
        // 图片在数据仓库 assets/guide/ 下；GitHub 直链在国内经常打不开，优先走 CDN，失败再回直链
        const file = encodeURI('assets/guide/通行证鉴假指南.png');
        const primary = 'https://cdn.jsdelivr.net/gh/awadwd/arknights-authorization-data@main/' + file;
        const backup = 'https://raw.githubusercontent.com/awadwd/arknights-authorization-data/refs/heads/main/' + file;
        uni.navigateTo({
          url: '/pages/image_viewer/image_viewer?src=' + encodeURIComponent(primary) +
               '&src2=' + encodeURIComponent(backup)
        });
      },

      // 跳转到角色详情
      goToCharacterDetail(char) {
        if (!char || !char.name) return;
        
        // 存储角色信息，让 Search 页面可以查询该角色出现的所有盒
        uni.setStorageSync('searchCharacterName', char.name);
        
        uni.navigateTo({
          url: '/pages/Search/Search'
        });
      },

      onCharacterImageError(index) {
        if (this.scanResult.characters[index]) {
          this.scanResult.characters[index].imageUrl = '/static/default-avatar.png';
          this.scanResult.characters[index].avatar = '/static/default-avatar.png';
        }
      },

      goToFeedback() {
        // 扫出来的条码没收录：直接把这条条码提交到服务端审核队列。
        // 没有条码（比如手动输入空表）就退回盒号反馈页。
        const bc = this.scanResult && this.scanResult.barcode;
        if (bc) {
          askBarcodeSubmit(bc);
          return;
        }
        uni.navigateTo({
          url: '/pages/box_feedback_new/box_feedback_new'
        });
      },

      showManualInput() {
        this.manualBarcode = '';
        this.showInputModal = true;
      },

      closeModal() {
        this.showInputModal = false;
      },

      confirmManualInput() {
        const barcode = this.cleanBarcode(this.manualBarcode);
        if (!barcode) {
          uni.showToast({ title: '请输入条码', icon: 'none' });
          return;
        }
        if (!/^\d{13}$/.test(barcode)) {
          uni.showToast({ title: '请输入13位数字条码', icon: 'none' });
          return;
        }
        this.closeModal();
        this.handleBarcode(barcode);
      },

      /**
       * 手动输入弹窗里那个贴在输入框右侧的「扫描」键。
       * 扫完直接回填输入框并查询，省掉「扫一次 → 再点确定」。
       * 微信端同样要过隐私授权：未同意时先挂起，回调里再重跑本方法。
       */
      scanIntoInput() {
        const doScan = () => {
          uni.scanCode({
            scanType: ['barCode'],
            success: (res) => {
              const code = this.cleanBarcode(res.result);
              if (!code) {
                uni.showToast({ title: '没识别到条码，请重试', icon: 'none' });
                return;
              }
              this.manualBarcode = code;
              this.confirmManualInput();
            },
            fail: (err) => {
              const msg = String((err && err.errMsg) || '');
              if (msg.indexOf('cancel') > -1) return;
              uni.showToast({ title: '扫描失败，请重试', icon: 'none' });
            }
          });
        };
        // #ifdef MP-WEIXIN
        if (typeof wx !== 'undefined' && wx.getPrivacySetting) {
          wx.getPrivacySetting({
            success: (res) => {
              if (res && res.needAuthorization) {
                this.pendingInputScan = true;
                this.showPrivacyDialog();
                return;
              }
              doScan();
            },
            fail: doScan
          });
          return;
        }
        // #endif
        doScan();
      },

      clearHistory() {
        uni.showModal({
          title: '提示',
          content: '确定清空扫描历史吗？',
          success: (res) => {
            if (res.confirm) {
              this.scanHistory = [];
              this.saveScanHistory();
            }
          }
        });
      },

      formatTime(timestamp) {
        const date = new Date(timestamp);
        const now = new Date();
        const diff = now - date;
        
        if (diff < 60000) return '刚刚';
        if (diff < 3600000) return Math.floor(diff / 60000) + '分钟前';
        if (diff < 86400000) return Math.floor(diff / 3600000) + '小时前';
        
        return fmtMonthDayTime(date);
      },

      goBack() {
        uni.navigateBack();
      }
    }
  }
</script>

<style>
  .scan-page {
    min-height: 100vh;
    background-color: #f5f6f8;
  }

  /* 内测提示横幅 */
  .beta-banner {
    display: flex;
    align-items: center;
    padding: 20rpx 30rpx;
    background: linear-gradient(135deg, #fff3e0, #ffe0b2);
    border-bottom: 2rpx solid #ffcc80;
  }

  .beta-icon {
    font-size: 32rpx;
    margin-right: 16rpx;
  }

  .beta-text {
    flex: 1;
    font-size: 26rpx;
    color: #e65100;
    line-height: 1.5;
  }

  .beta-close {
    font-size: 32rpx;
    color: #999;
    padding: 10rpx;
    margin-left: 16rpx;
  }

  /* 扫描区域 */
  .scan-section {
    padding: 40rpx 30rpx;
  }

  .scan-card {
    background-color: #ffffff;
    border-radius: 24rpx;
    padding: 60rpx 40rpx;
    text-align: center;
    box-shadow: 0 4rpx 20rpx rgba(0, 0, 0, 0.06);
  }

  .scan-icon-img {
    width: 120rpx;
    height: 120rpx;
    margin-bottom: 30rpx;
  }

  .scan-title {
    font-size: 36rpx;
    font-weight: bold;
    color: #333;
    display: block;
    margin-bottom: 16rpx;
  }

  .scan-desc {
    font-size: 26rpx;
    color: #999;
    display: block;
    margin-bottom: 50rpx;
  }

  .scan-btn {
    background: linear-gradient(135deg, #409EFF, #66b1ff);
    color: #fff;
    padding: 30rpx 80rpx;
    border-radius: 50rpx;
    display: inline-block;
  }

  .btn-text {
    font-size: 32rpx;
    font-weight: bold;
  }

  .manual-input {
    margin-top: 30rpx;
  }

  .manual-text {
    font-size: 26rpx;
    color: #409EFF;
    text-decoration: underline;
  }

  /* 结果区域 */
  .result-section {
    padding: 0 30rpx 30rpx;
  }

  .result-card {
    background-color: #ffffff;
    border-radius: 24rpx;
    padding: 40rpx;
    box-shadow: 0 4rpx 20rpx rgba(0, 0, 0, 0.06);
  }

  .result-card.found {
    border-left: 8rpx solid #67c23a;
  }

  .result-card.not-found {
    border-left: 8rpx solid #f56c6c;
  }

  .result-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 30rpx;
  }

  .result-title {
    font-size: 32rpx;
    font-weight: bold;
    color: #333;
  }

  .feedback-link {
    font-size: 24rpx;
    color: #409EFF;
    text-decoration: underline;
  }

  .result-body {
    margin-bottom: 40rpx;
  }

  .barcode-text {
    font-size: 28rpx;
    color: #666;
    font-family: monospace;
    display: block;
    margin-bottom: 20rpx;
  }

  .box-info {
    display: flex;
    flex-direction: column;
    gap: 10rpx;
  }

  .box-id {
    font-size: 48rpx;
    font-weight: bold;
    color: #409EFF;
  }

  .box-name {
    font-size: 26rpx;
    color: #999;
  }

  .not-found-tip {
    font-size: 28rpx;
    color: #f56c6c;
  }

  /* 角色卡片区域 */
  .characters-section {
    margin: 30rpx 0;
    padding: 30rpx;
    background-color: #f8f9fa;
    border-radius: 16rpx;
  }

  .section-title-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 24rpx;
  }

  .section-title {
    font-size: 30rpx;
    font-weight: bold;
    color: #333;
  }

  .character-count {
    font-size: 24rpx;
    color: #999;
  }

  .characters-grid {
    display: flex;
    flex-wrap: wrap;
    gap: 20rpx;
  }

  .character-card {
    width: calc(20% - 16rpx);
    min-width: 120rpx;
    background-color: #ffffff;
    border-radius: 16rpx;
    padding: 20rpx 10rpx;
    text-align: center;
    box-shadow: 0 2rpx 10rpx rgba(0, 0, 0, 0.05);
    transition: transform 0.2s;
  }

  .character-card:active {
    transform: scale(0.95);
  }

  .character-avatar-wrap {
    position: relative;
    width: 80rpx;
    height: 80rpx;
    margin: 0 auto 12rpx;
  }

  .character-avatar {
    width: 80rpx;
    height: 80rpx;
    border-radius: 50%;
    background-color: #f0f0f0;
  }

  .hot-icon {
    position: absolute;
    top: -6rpx;
    right: -6rpx;
    width: 32rpx;
    height: 32rpx;
  }

  .character-info {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6rpx;
  }

  .character-name {
    font-size: 24rpx;
    color: #333;
    font-weight: 500;
  }

  .elite-tag {
    font-size: 20rpx;
    color: #ff9800;
    background-color: #fff3e0;
    padding: 4rpx 12rpx;
    border-radius: 8rpx;
  }

  /* 操作按钮 */
  .result-actions {
    display: flex;
    gap: 16rpx;
    flex-wrap: wrap;
  }

  .action-btn {
    flex: 1;
    min-width: 160rpx;
    padding: 24rpx 0;
    border-radius: 12rpx;
    text-align: center;
    background-color: #f5f6f8;
  }

  .action-btn.primary {
    background: #409EFF;
    color: #fff;
  }

  .action-btn.highlight {
    background: linear-gradient(135deg, #ff9800, #ffb74d);
    color: #fff;
  }

  .action-btn.warning {
    background: linear-gradient(135deg, #67c23a, #85ce61);
    color: #fff;
  }

  /* 调试信息 */
  .debug-info {
    padding: 10rpx 30rpx;
    background: #f5f5f5;
    margin: 10rpx 30rpx;
    border-radius: 8rpx;
  }

  .debug-text {
    font-size: 20rpx;
    color: #999;
    word-break: break-all;
    font-family: monospace;
  }

  /* 历史记录 */
  .history-section {
    padding: 0 30rpx 30rpx;
  }

  .section-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 20rpx;
  }

  .history-list {
    background-color: #ffffff;
    border-radius: 16rpx;
    overflow: hidden;
  }

  .history-item {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 24rpx 30rpx;
    border-bottom: 1rpx solid #f0f0f0;
  }

  .history-item:last-child {
    border-bottom: none;
  }

  .history-main {
    flex: 1;
    display: flex;
    flex-direction: column;
  }

  .history-barcode {
    font-size: 28rpx;
    color: #333;
    font-family: monospace;
  }

  .history-box {
    font-size: 24rpx;
    color: #409EFF;
    margin-top: 6rpx;
  }

  .history-box.unknown {
    color: #999;
  }

  .history-time {
    font-size: 22rpx;
    color: #bbb;
  }

  /* 弹窗 */
  .modal-mask {
    position: fixed;
    inset: 0;
    background-color: rgba(0, 0, 0, 0.5);
    z-index: 100;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .modal-content {
    background-color: #ffffff;
    border-radius: 24rpx;
    width: 80%;
    max-width: 600rpx;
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

  .modal-close {
    font-size: 32rpx;
    color: #999;
    padding: 10rpx;
  }

  .modal-body {
    padding: 40rpx 30rpx;
  }

  .barcode-input-row {
    display: flex;
    align-items: stretch;
  }

  .barcode-input {
    flex: 1 1 auto;
    min-width: 0;
    background-color: #f5f6f8;
    border-radius: 12rpx;
    padding: 24rpx 30rpx;
    font-size: 32rpx;
    font-family: monospace;
    text-align: center;
    box-sizing: border-box;
  }

  /* 贴在输入框右侧的扫码键：和输入框同高、同圆角，视觉上是输入框的一部分 */
  .barcode-scan-btn {
    flex: 0 0 auto;
    width: 146rpx;
    margin-left: 12rpx;
    border-radius: 12rpx;
    background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
    display: flex;
    flex-direction: row;
    align-items: center;
    justify-content: center;
  }

  /* 图标用 CSS 画（四角取景框 + 扫描线），不依赖图片资源，任何平台都不会「白块」 */
  .scan-frame {
    position: relative;
    width: 34rpx;
    height: 34rpx;
  }

  .corner {
    position: absolute;
    width: 13rpx;
    height: 13rpx;
    border: 3rpx solid #fff;
    box-sizing: border-box;
  }

  .corner.tl { left: 0; top: 0; border-right: none; border-bottom: none; border-top-left-radius: 3rpx; }
  .corner.tr { right: 0; top: 0; border-left: none; border-bottom: none; border-top-right-radius: 3rpx; }
  .corner.bl { left: 0; bottom: 0; border-right: none; border-top: none; border-bottom-left-radius: 3rpx; }
  .corner.br { right: 0; bottom: 0; border-left: none; border-top: none; border-bottom-right-radius: 3rpx; }

  .scan-line {
    position: absolute;
    left: 3rpx;
    right: 3rpx;
    top: 50%;
    height: 3rpx;
    margin-top: -2rpx;
    background: #fff;
  }

  .barcode-scan-text {
    margin-left: 8rpx;
    font-size: 24rpx;
    line-height: 1;
    color: #fff;
  }

  .input-hint {
    font-size: 24rpx;
    color: #999;
    text-align: center;
    margin-top: 20rpx;
    display: block;
  }

  .modal-footer {
    display: flex;
    border-top: 1rpx solid #f0f0f0;
  }

  .modal-btn {
    flex: 1;
    padding: 30rpx 0;
    text-align: center;
    font-size: 30rpx;
  }

  .modal-btn.cancel {
    color: #666;
    border-right: 1rpx solid #f0f0f0;
  }

  .modal-btn.confirm {
    color: #409EFF;
    font-weight: bold;
  }

  /* 底部链接 */
  .bottom-links {
    padding: 30rpx 40rpx 60rpx;
    display: flex;
    flex-direction: column;
    gap: 20rpx;
  }

  .bottom-link .ak-icon {
    margin-right: 10rpx;
  }
  .bottom-link {
    display: flex;
    flex-direction: row;
    align-items: center;
    justify-content: center;
    font-size: 28rpx;
    color: #409EFF;
    text-align: center;
    padding: 20rpx;
    background-color: #fff;
    border-radius: 12rpx;
    border: 1rpx solid #e8e8e8;
  }

  /* 隐私协议弹窗 */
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

  .privacy-item {
    display: block;
    font-size: 26rpx;
    color: #666;
    line-height: 1.8;
    padding-left: 20rpx;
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
  }</style>
