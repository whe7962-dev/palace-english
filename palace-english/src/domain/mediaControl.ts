/** 停止页面里本应用正在播放的音视频，不删除任何文件或录音。 */
export function stopCourseMediaPlayback(root: ParentNode | null = typeof document === 'undefined' ? null : document): void {
  if (!root) {
    return;
  }
  root.querySelectorAll('audio, video').forEach((node) => {
    const media = node as HTMLMediaElement;
    try {
      media.pause();
      media.currentTime = 0;
    } catch {
      // 部分媒体在尚未加载完成时不能重置进度，忽略即可。
    }
  });
}
