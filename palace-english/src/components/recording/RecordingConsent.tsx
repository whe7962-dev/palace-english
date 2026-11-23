import { PrimaryButton, SecondaryButton } from '../shared/UiBits';

interface Props {
  onAgree: () => void;
  onCancel: () => void;
}

export const RECORDING_NOTICE_KEY = 'palace-english.recording-notice-acked.v1';

export function RecordingConsent({ onAgree, onCancel }: Props) {
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="recording-notice-title">
      <div className="modal">
        <h2 id="recording-notice-title">关于录音保存</h2>
        <p className="lede">
          录音只保存在你当前使用的浏览器里，之后可以回听或删除。清除浏览器数据后，这些录音可能会丢失。本试用版没有登录，也不会同步到其他设备。
        </p>
        <p className="lede">
          打分功能还没准备好，录音不会被上传。以后如果要打分，会再问你一次，也会说明录音会保存多久。
        </p>
        <div className="actions" style={{ padding: 0 }}>
          <SecondaryButton onClick={onCancel}>稍后再说</SecondaryButton>
          <PrimaryButton onClick={onAgree}>我知道了，开始录音</PrimaryButton>
        </div>
      </div>
    </div>
  );
}
