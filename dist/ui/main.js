import { BilibiliResolver } from '../domain/bilibili_resolver.js';
import { BilibiliAuth, SESSION_SECRET_KEY } from '../domain/bilibili_auth.js';
import { runMediaPipeline } from '../domain/media_pipeline.js';
import { buildMediaRequest } from './request.js';
import { MediaSynchronizer } from './media_synchronizer.js';
import { toQrDataUrl } from './qr_code.js';
const api = window.pluginAPI;
const sourceForm = document.querySelector('#source-form');
const downloadForm = document.querySelector('#download-form');
const sourceInput = document.querySelector('#source-input');
const previewEmpty = document.querySelector('#preview-empty');
const mediaCard = document.querySelector('#media-card');
const titleElement = document.querySelector('#media-title');
const metaElement = document.querySelector('#media-meta');
const videoElement = document.querySelector('#video-preview');
const audioElement = document.querySelector('#audio-preview');
const videoQuality = document.querySelector('#video-quality');
const audioQuality = document.querySelector('#audio-quality');
const fileName = document.querySelector('#file-name');
const chooseDirectory = document.querySelector('#choose-directory');
const directoryValue = document.querySelector('#directory-value');
const downloadButton = document.querySelector('#download-button');
const downloadState = document.querySelector('#download-state');
const streamCount = document.querySelector('#stream-count');
const status = document.querySelector('#status');
const loginStatus = document.querySelector('#login-status');
const loginButton = document.querySelector('#login-button');
const loginDialog = document.querySelector('#login-dialog');
const loginClose = document.querySelector('#login-close');
const loginMessage = document.querySelector('#login-message');
const loginQr = document.querySelector('#login-qr');
let resolvedMedia;
let outputGrant = null;
const auth = api ? new BilibiliAuth(api) : null;
const synchronizer = videoElement && audioElement ? new MediaSynchronizer(videoElement, audioElement, () => setStatus('音视频同步播放失败，请重新开始预览。', 'error')) : null;
let loginPollTimer;
function setStatus(message, state = 'ready') {
    if (!status)
        return;
    status.textContent = message;
    status.dataset.state = state;
}
function qualityValue(value) {
    const match = value?.match(/(\d+)/);
    return match ? Number(match[1]) : 0;
}
function displayError(error) {
    const code = error instanceof Error ? error.message : 'BILIBILI_API_ERROR';
    const privateAddress = code.match(/PLUGIN_NETWORK_PRIVATE_DENIED:\s*([^\s]+)\s+resolved to blocked address\s+([^\s]+)/);
    if (privateAddress) {
        setStatus(`网络安全拦截：媒体域名 ${privateAddress[1]} 解析到了保留地址 ${privateAddress[2]}。如果 Mihomo 使用 Fake-IP，请将 +.${privateAddress[1]} 加入 dns.fake-ip-filter 并重载配置。`, 'error');
        console.error('[Bilibili Media] blocked media host', { hostname: privateAddress[1], address: privateAddress[2] });
        return;
    }
    const messages = {
        BILIBILI_AUTH_REQUIRED: 'B 站接口要求登录，请先在浏览器完成登录后重试。',
        BILIBILI_URL_INVALID: '请输入有效的 AV、BV 或 B 站视频链接。',
        BILIBILI_SHORT_URL_UNSUPPORTED: '暂不支持 b23.tv 短链接，请粘贴完整视频链接。',
        BILIBILI_STREAMS_UNAVAILABLE: '没有解析到可用的音视频流。',
        BILIBILI_AUDIO_UNAVAILABLE: '该视频没有可用的独立音频流。',
    };
    setStatus(messages[code] ?? code, 'error');
}
function clearLoginPoll() {
    if (loginPollTimer !== undefined)
        window.clearInterval(loginPollTimer);
    loginPollTimer = undefined;
}
function renderLogin(statusValue) {
    if (loginStatus)
        loginStatus.textContent = statusValue === 'logged-in' ? '已登录，会员质量可用' : statusValue === 'scanned' ? '已扫码，请在手机确认' : statusValue === 'waiting' ? '等待扫码' : statusValue === 'expired' ? '二维码已过期' : '未登录';
    if (loginButton)
        loginButton.textContent = statusValue === 'logged-in' ? '退出登录' : '登录';
    if (loginMessage)
        loginMessage.textContent = statusValue === 'scanned' ? '已扫码，请在手机客户端确认登录。' : statusValue === 'expired' ? '二维码已过期，请关闭后重新登录。' : '使用 B 站手机客户端扫描二维码以解锁登录后可用的音视频质量。';
}
async function credentialFor(url) {
    if (!auth || (await auth.getStatus()).status !== 'logged-in')
        return undefined;
    return { secretKey: SESSION_SECRET_KEY, allowedOrigins: [new URL(url).origin] };
}
async function beginLogin() {
    if (!auth || !loginDialog || !loginQr)
        return;
    clearLoginPoll();
    try {
        const qr = await auth.start();
        loginQr.src = await toQrDataUrl(qr.url);
        loginDialog.hidden = false;
        renderLogin('waiting');
        loginPollTimer = window.setInterval(() => {
            void auth.poll(qr.key).then(state => {
                renderLogin(state.status);
                if (state.status === 'logged-in' || state.status === 'expired' || state.status === 'error') {
                    clearLoginPoll();
                    if (state.status === 'logged-in') {
                        loginDialog.hidden = true;
                        setStatus('登录成功，重新解析视频即可获取可用的更高质量。', 'success');
                    }
                }
            }).catch(displayError);
        }, 2_000);
    }
    catch (error) {
        displayError(error);
    }
}
function streamLabel(stream) {
    if (stream.kind === 'audio')
        return `${stream.quality ?? '音频'}${stream.bitrate ? ` · ${Math.round(stream.bitrate / 1000)} kbps` : ''}`;
    return `${stream.quality ?? '视频'}${stream.width && stream.height ? ` · ${stream.width}×${stream.height}` : ''}`;
}
async function updatePreview() {
    if (!api || !resolvedMedia || !videoQuality || !audioQuality || !videoElement || !audioElement)
        return;
    const video = resolvedMedia.streams.find(stream => stream.id === videoQuality.value && stream.kind === 'video');
    const audio = resolvedMedia.streams.find(stream => stream.id === audioQuality.value && stream.kind === 'audio');
    if (!video || !audio)
        return;
    try {
        const resumeAt = videoElement.currentTime;
        const shouldResume = !videoElement.paused || !audioElement.paused;
        videoElement.pause();
        audioElement.pause();
        const [videoPreview, audioPreview] = await Promise.all([
            api.media.preview(video.url, video.mimeType, { Referer: 'https://www.bilibili.com/', 'User-Agent': navigator.userAgent }, await credentialFor(video.url)),
            api.media.preview(audio.url, audio.mimeType, { Referer: 'https://www.bilibili.com/', 'User-Agent': navigator.userAgent }, await credentialFor(audio.url)),
        ]);
        console.info('[Bilibili Media] preview sources', {
            videoHost: new URL(video.url).hostname,
            audioHost: new URL(audio.url).hostname,
            videoProxy: videoPreview.url,
            audioProxy: audioPreview.url,
        });
        const waitForMetadata = (element, label) => new Promise((resolve, reject) => {
            if (element.readyState >= HTMLMediaElement.HAVE_METADATA) {
                resolve();
                return;
            }
            let timer = 0;
            const cleanup = () => {
                element.removeEventListener('loadedmetadata', onLoaded);
                element.removeEventListener('error', onError);
                window.clearTimeout(timer);
            };
            const onLoaded = () => { cleanup(); resolve(); };
            const onError = () => {
                const mediaError = element.error;
                const message = `${label} preview failed (media error ${mediaError?.code ?? 'unknown'})`;
                console.error('[Bilibili Media] preview load failed', { label, code: mediaError?.code, networkState: element.networkState, readyState: element.readyState });
                cleanup();
                reject(new Error(message));
            };
            timer = window.setTimeout(() => { cleanup(); reject(new Error(`${label} preview timed out`)); }, 20_000);
            element.addEventListener('loadedmetadata', onLoaded, { once: true });
            element.addEventListener('error', onError, { once: true });
        });
        videoElement.removeAttribute('src');
        audioElement.removeAttribute('src');
        videoElement.load();
        audioElement.load();
        const videoLoaded = waitForMetadata(videoElement, 'Video');
        const audioLoaded = waitForMetadata(audioElement, 'Audio');
        videoElement.src = videoPreview.url;
        audioElement.src = audioPreview.url;
        videoElement.load();
        audioElement.load();
        await Promise.all([videoLoaded, audioLoaded]);
        videoElement.currentTime = Math.min(resumeAt, Number.isFinite(videoElement.duration) ? videoElement.duration : resumeAt);
        audioElement.currentTime = Math.min(resumeAt, Number.isFinite(audioElement.duration) ? audioElement.duration : resumeAt);
        if (shouldResume)
            await videoElement.play();
    }
    catch (error) {
        displayError(error);
    }
}
function fillSelect(select, streams) {
    if (!select)
        return;
    select.innerHTML = '';
    for (const stream of streams) {
        const option = document.createElement('option');
        option.value = stream.id;
        option.textContent = streamLabel(stream);
        select.append(option);
    }
}
function showResolved(media) {
    resolvedMedia = media;
    const videos = [...media.streams.filter(stream => stream.kind === 'video')].sort((left, right) => qualityValue(right.quality) - qualityValue(left.quality));
    const audios = [...media.streams.filter(stream => stream.kind === 'audio')].sort((left, right) => (right.bitrate ?? 0) - (left.bitrate ?? 0));
    fillSelect(videoQuality, videos);
    fillSelect(audioQuality, audios);
    if (videoQuality)
        videoQuality.disabled = videos.length === 0;
    if (audioQuality)
        audioQuality.disabled = audios.length === 0;
    if (fileName) {
        fileName.disabled = false;
        fileName.value = `${media.title.replace(/[^\w\u4e00-\u9fff.-]+/g, '_').slice(0, 80) || 'bilibili-video'}.mp4`;
    }
    if (downloadButton)
        downloadButton.disabled = !videos.length || !audios.length;
    if (downloadState)
        downloadState.textContent = '已解析';
    if (streamCount)
        streamCount.textContent = `${videos.length} 个视频 · ${audios.length} 个音频`;
    if (titleElement)
        titleElement.textContent = media.title;
    if (metaElement)
        metaElement.textContent = media.uploader ? `UP 主 · ${media.uploader}` : 'Bilibili video';
    previewEmpty?.setAttribute('hidden', '');
    mediaCard?.removeAttribute('hidden');
    void updatePreview();
}
sourceForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const input = sourceInput?.value.trim() ?? '';
    if (!input || !api)
        return;
    setStatus('正在解析视频与音频流…');
    try {
        const media = await new BilibiliResolver(api).resolve(input);
        showResolved(media);
        setStatus('解析完成，可以预览或开始下载。', 'success');
    }
    catch (error) {
        displayError(error);
    }
});
loginButton?.addEventListener('click', async () => {
    if (!auth)
        return;
    if ((await auth.getStatus()).status === 'logged-in') {
        clearLoginPoll();
        await auth.logout();
        renderLogin('logged-out');
        setStatus('已退出 B 站登录。', 'success');
        return;
    }
    await beginLogin();
});
loginClose?.addEventListener('click', () => { clearLoginPoll(); if (loginDialog)
    loginDialog.hidden = true; });
void auth?.getStatus().then(state => renderLogin(state.status));
window.addEventListener('beforeunload', () => { clearLoginPoll(); synchronizer?.dispose(); });
videoQuality?.addEventListener('change', () => void updatePreview());
audioQuality?.addEventListener('change', () => void updatePreview());
chooseDirectory?.addEventListener('click', async () => {
    if (!api)
        return;
    try {
        outputGrant = await api.files.pickDirectoryGrant();
        if (directoryValue)
            directoryValue.textContent = outputGrant?.rootPath ?? '未选择目录';
    }
    catch (error) {
        displayError(error);
    }
});
downloadForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!api || !resolvedMedia || !outputGrant || !videoQuality || !audioQuality || !fileName) {
        setStatus('请先解析视频并选择输出目录。', 'error');
        return;
    }
    const mode = (new FormData(downloadForm).get('mode') ?? 'merge');
    const request = buildMediaRequest({ url: sourceInput?.value ?? '', videoQuality: resolvedMedia.streams.find(stream => stream.id === videoQuality.value)?.quality, audioQuality: resolvedMedia.streams.find(stream => stream.id === audioQuality.value)?.quality, mode, grantId: outputGrant.id, fileName: fileName.value });
    if (downloadButton)
        downloadButton.disabled = true;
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
        if (downloadState)
            downloadState.textContent = '已完成';
    }
    catch (error) {
        displayError(error);
    }
    finally {
        if (downloadButton)
            downloadButton.disabled = false;
    }
});
