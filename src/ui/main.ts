import { BilibiliResolver, type ResolvedBilibiliMedia, type ResolvedBilibiliStream } from '../domain/bilibili_resolver.js';
import { runMediaPipeline } from '../domain/media_pipeline.js';
import { buildMediaRequest } from './request.js';

const api = window.pluginAPI;
const sourceForm = document.querySelector<HTMLFormElement>('#source-form');
const downloadForm = document.querySelector<HTMLFormElement>('#download-form');
const sourceInput = document.querySelector<HTMLInputElement>('#source-input');
const previewEmpty = document.querySelector<HTMLElement>('#preview-empty');
const mediaCard = document.querySelector<HTMLElement>('#media-card');
const titleElement = document.querySelector<HTMLElement>('#media-title');
const metaElement = document.querySelector<HTMLElement>('#media-meta');
const videoElement = document.querySelector<HTMLVideoElement>('#video-preview');
const audioElement = document.querySelector<HTMLAudioElement>('#audio-preview');
const videoQuality = document.querySelector<HTMLSelectElement>('#video-quality');
const audioQuality = document.querySelector<HTMLSelectElement>('#audio-quality');
const fileName = document.querySelector<HTMLInputElement>('#file-name');
const chooseDirectory = document.querySelector<HTMLButtonElement>('#choose-directory');
const directoryValue = document.querySelector<HTMLElement>('#directory-value');
const downloadButton = document.querySelector<HTMLButtonElement>('#download-button');
const downloadState = document.querySelector<HTMLElement>('#download-state');
const streamCount = document.querySelector<HTMLElement>('#stream-count');
const status = document.querySelector<HTMLElement>('#status');

let resolvedMedia: ResolvedBilibiliMedia | undefined;
let outputGrant: { id: string; rootPath: string } | null = null;

function setStatus(message: string, state: 'ready' | 'error' | 'success' = 'ready') {
  if (!status) return;
  status.textContent = message;
  status.dataset.state = state;
}

function qualityValue(value?: string) {
  const match = value?.match(/(\d+)/);
  return match ? Number(match[1]) : 0;
}

function displayError(error: unknown) {
  const code = error instanceof Error ? error.message : 'BILIBILI_API_ERROR';
  const messages: Record<string, string> = {
    BILIBILI_AUTH_REQUIRED: 'B 站接口要求登录，请先在浏览器完成登录后重试。',
    BILIBILI_URL_INVALID: '请输入有效的 AV、BV 或 B 站视频链接。',
    BILIBILI_SHORT_URL_UNSUPPORTED: '暂不支持 b23.tv 短链接，请粘贴完整视频链接。',
    BILIBILI_STREAMS_UNAVAILABLE: '没有解析到可用的音视频流。',
    BILIBILI_AUDIO_UNAVAILABLE: '该视频没有可用的独立音频流。',
  };
  setStatus(messages[code] ?? code, 'error');
}

function streamLabel(stream: ResolvedBilibiliStream) {
  if (stream.kind === 'audio') return `${stream.quality ?? '音频'}${stream.bitrate ? ` · ${Math.round(stream.bitrate / 1000)} kbps` : ''}`;
  return `${stream.quality ?? '视频'}${stream.width && stream.height ? ` · ${stream.width}×${stream.height}` : ''}`;
}

async function updatePreview() {
  if (!api || !resolvedMedia || !videoQuality || !audioQuality || !videoElement || !audioElement) return;
  const video = resolvedMedia.streams.find(stream => stream.id === videoQuality.value && stream.kind === 'video');
  const audio = resolvedMedia.streams.find(stream => stream.id === audioQuality.value && stream.kind === 'audio');
  if (!video || !audio) return;
  try {
    const [videoPreview, audioPreview] = await Promise.all([
      api.media.preview(video.url, video.mimeType, { Referer: 'https://www.bilibili.com/' }),
      api.media.preview(audio.url, audio.mimeType, { Referer: 'https://www.bilibili.com/' }),
    ]);
    videoElement.src = videoPreview.url;
    audioElement.src = audioPreview.url;
  } catch (error) {
    displayError(error);
  }
}

function fillSelect(select: HTMLSelectElement | null, streams: ResolvedBilibiliStream[]) {
  if (!select) return;
  select.innerHTML = '';
  for (const stream of streams) {
    const option = document.createElement('option');
    option.value = stream.id;
    option.textContent = streamLabel(stream);
    select.append(option);
  }
}

function showResolved(media: ResolvedBilibiliMedia) {
  resolvedMedia = media;
  const videos = [...media.streams.filter(stream => stream.kind === 'video')].sort((left, right) => qualityValue(right.quality) - qualityValue(left.quality));
  const audios = [...media.streams.filter(stream => stream.kind === 'audio')].sort((left, right) => (right.bitrate ?? 0) - (left.bitrate ?? 0));
  fillSelect(videoQuality, videos);
  fillSelect(audioQuality, audios);
  if (videoQuality) videoQuality.disabled = videos.length === 0;
  if (audioQuality) audioQuality.disabled = audios.length === 0;
  if (fileName) { fileName.disabled = false; fileName.value = `${media.title.replace(/[^\w\u4e00-\u9fff.-]+/g, '_').slice(0, 80) || 'bilibili-video'}.mp4`; }
  if (downloadButton) downloadButton.disabled = !videos.length || !audios.length;
  if (downloadState) downloadState.textContent = '已解析';
  if (streamCount) streamCount.textContent = `${videos.length} 个视频 · ${audios.length} 个音频`;
  if (titleElement) titleElement.textContent = media.title;
  if (metaElement) metaElement.textContent = media.uploader ? `UP 主 · ${media.uploader}` : 'Bilibili video';
  previewEmpty?.setAttribute('hidden', '');
  mediaCard?.removeAttribute('hidden');
  void updatePreview();
}

sourceForm?.addEventListener('submit', async event => {
  event.preventDefault();
  const input = sourceInput?.value.trim() ?? '';
  if (!input || !api) return;
  setStatus('正在解析视频与音频流…');
  try {
    const media = await new BilibiliResolver(api).resolve(input);
    showResolved(media);
    setStatus('解析完成，可以预览或开始下载。', 'success');
  } catch (error) { displayError(error); }
});

videoQuality?.addEventListener('change', () => void updatePreview());
audioQuality?.addEventListener('change', () => void updatePreview());

chooseDirectory?.addEventListener('click', async () => {
  if (!api) return;
  try {
    outputGrant = await api.files.pickDirectoryGrant();
    if (directoryValue) directoryValue.textContent = outputGrant?.rootPath ?? '未选择目录';
  } catch (error) { displayError(error); }
});

downloadForm?.addEventListener('submit', async event => {
  event.preventDefault();
  if (!api || !resolvedMedia || !outputGrant || !videoQuality || !audioQuality || !fileName) {
    setStatus('请先解析视频并选择输出目录。', 'error');
    return;
  }
  const mode = (new FormData(downloadForm).get('mode') ?? 'merge') as 'merge' | 'separate';
  const request = buildMediaRequest({ url: sourceInput?.value ?? '', videoQuality: resolvedMedia.streams.find(stream => stream.id === videoQuality.value)?.quality, audioQuality: resolvedMedia.streams.find(stream => stream.id === audioQuality.value)?.quality, mode, grantId: outputGrant.id, fileName: fileName.value });
  if (downloadButton) downloadButton.disabled = true;
  setStatus(mode === 'merge' ? '正在下载并合并音视频…' : '正在分别下载音视频…');
  try {
    const result = await runMediaPipeline(api, {
      media: resolvedMedia,
      videoQuality: request.videoQuality,
      audioQuality: request.audioQuality,
      mode: request.mode,
      grantId: request.grantId,
      fileName: request.fileName,
      transcode: mode === 'merge' ? { outputGrantId: outputGrant.id, outputPath: request.fileName, options: { format: 'mp4', videoCodec: 'copy', audioCodec: 'copy' } } : undefined,
    });
    setStatus(mode === 'merge' ? `已完成：${result.outputPath}` : `已完成：视频与音频已输出到 ${outputGrant.rootPath}`, 'success');
    if (downloadState) downloadState.textContent = '已完成';
  } catch (error) { displayError(error); }
  finally { if (downloadButton) downloadButton.disabled = false; }
});
