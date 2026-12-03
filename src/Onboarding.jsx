import { Button } from './ui.jsx';
import { seedLedger } from './sample.js';
import './onboarding.css';

const openingAccountIds = new Set(['cmb', 'cmb-wealth', 'broker']);
const openingRecordIds = new Set(['b-cmb-25', 'b-w1-25', 'b-stock-25']);

export const guideExample = {
  formatVersion: seedLedger.formatVersion,
  accounts: seedLedger.accounts.filter(account => openingAccountIds.has(account.id)),
  records: seedLedger.records.filter(record => openingRecordIds.has(record.id)),
  schedules: [],
};

// The Android file picker can change the reference location when the user saves it.
export const promptStart = '请参考 ';
export const promptEnd = '，帮我做期初盘点。等我确认录入完毕后，把完整账本放进一个可以复制的 JSON 代码块。';
export function guidePrompt(reference) {
  return promptStart + reference + promptEnd;
}

export function Guide({fromSettings = false, onBack, onAI, onImport, onManual, onSample, brandImage}) {
  return <scroll-view className="ob-guide" scroll-orientation="vertical">
    <view className="ob-guide-inner">
      <view className="ob-brand-row">
        <text className="ob-brand-name">朕的钱</text>
      </view>
      <view className="ob-hero">
        <image className="ob-hero-cat" src={brandImage || 'asset:///touch-icon.png'} />
        <text className="ob-hero-title">{fromSettings?'建账引导':'建立你的\n第一本账'}</text>
        <text className="ob-hero-copy">把资产逐项告诉 AI，核对后将完整账本粘贴回来。</text>
        <Button primary onClick={onAI}>✦　用自己的 AI 建账</Button>
      </view>
      <view className="ob-choice-list">
        <view className="ob-choice-row" accessibility-element accessibility-traits="button" bindtap={onImport}>
          <text className="ob-row-icon">▤</text><text className="ob-row-label">导入已有账本</text><text className="ob-row-arrow">›</text>
        </view>
        <view className="ob-choice-row" accessibility-element accessibility-traits="button" bindtap={onManual}>
          <text className="ob-row-icon">✎</text><text className="ob-row-label">手动建账</text><text className="ob-row-arrow">›</text>
        </view>
        <view className="ob-choice-row" accessibility-element accessibility-traits="button" bindtap={onSample}>
          <text className="ob-row-icon">▧</text><text className="ob-row-label">载入示例账本</text><text className="ob-row-arrow">›</text>
        </view>
      </view>
      {fromSettings&&<Button small onClick={onBack}>返回设置</Button>}
    </view>
  </scroll-view>;
}

export function GuideChat({reference, onCopy, onDownloadReference}) {
  const jsonLines = JSON.stringify(guideExample, null, 2).split('\n');

  return <view className="ob-chat">
    <view className="ob-chat-turn ob-user-turn">
      <text className="ob-speaker">你</text>
      <view className="ob-bubble ob-user-bubble ob-prompt-card" accessibility-element accessibility-traits="button" accessibility-label="复制建账提示词" bindtap={onCopy}>
        <text className="ob-prompt-text">{guidePrompt(reference)}</text>
        <text className="ob-copy-hint">点击复制提示词</text>
      </view>
      {onDownloadReference
        ? <view className="ob-download-reference"><Button small onClick={onDownloadReference}>下载账本格式参考</Button></view>
        : <text className="ob-file-note">首次复制时会保存参考文件。如果 AI 无法读取手机路径，可在 AI 中选择这份文件。</text>}
    </view>

    <view className="ob-chat-turn">
      <text className="ob-speaker">AI</text>
      <view className="ob-bubble"><text>请告诉我盘点日期，以及每个账户的名称、类型、币种和金额。</text></view>
    </view>

    <view className="ob-chat-turn ob-user-turn">
      <text className="ob-speaker">你</text>
      <view className="ob-bubble ob-user-bubble">
        <text>2025 年 11 月 1 日上午盘点，都是人民币。</text>
        <view className="ob-inventory">
          <text>招商银行活期存款：18 万元</text>
          <text>招商银行稳健理财：7.8 万元</text>
          <text>华泰证券账户总资产：11 万元</text>
        </view>
      </view>
    </view>

    <view className="ob-chat-turn">
      <text className="ob-speaker">AI</text>
      <view className="ob-bubble">
        <text>我把三项记作 2025-11-01 的期初余额：</text>
        <view className="ob-check-list">
          <text>招商银行活期　180,000 元</text>
          <text>招商银行稳健理财　78,000 元</text>
          <text>华泰证券账户总资产　110,000 元</text>
        </view>
        <text>合计 368,000 元（36.8 万元）。确认这三项吗？</text>
      </view>
    </view>

    <view className="ob-chat-turn ob-user-turn">
      <text className="ob-speaker">你</text>
      <view className="ob-bubble ob-user-bubble"><text>确认，这就是全部期初资产。</text></view>
    </view>

    <view className="ob-chat-turn">
      <text className="ob-speaker">AI · JSON 回复示意</text>
      <view className="ob-bubble ob-json-bubble">
        <text>下面展示完整账本 JSON。实际使用时，复制 AI 回复的 JSON，再回到应用粘贴导入。</text>
        <view className="ob-json-meta"><text>JSON</text><text>复制 JSON（示意）</text></view>
        <scroll-view className="ob-json-scroll" scroll-orientation="vertical">
          <view className="ob-json-lines">{jsonLines.map((line, index) => <text key={index}>{line || ' '}</text>)}</view>
        </scroll-view>
      </view>
    </view>
  </view>;
}
