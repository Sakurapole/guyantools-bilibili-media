import { buildMediaRequest } from './request';
const form = document.querySelector('#media-form');
const status = document.querySelector('#status');
function setStatus(message, error = false) {
    if (!status)
        return;
    status.textContent = message;
    status.dataset.state = error ? 'error' : 'ready';
}
form?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const formData = new FormData(form);
    let tags;
    const tagsText = String(formData.get('tags') ?? '').trim();
    if (tagsText) {
        try {
            tags = JSON.parse(tagsText);
        }
        catch {
            setStatus('Tags must be valid JSON.', true);
            return;
        }
    }
    const request = buildMediaRequest({
        url: String(formData.get('url') ?? ''),
        quality: String(formData.get('quality') ?? ''),
        grantId: String(formData.get('grantId') ?? ''),
        fileName: String(formData.get('fileName') ?? ''),
        tags,
    });
    if (!request.url || !request.grantId || !request.fileName) {
        setStatus('URL, output grant, and filename are required.', true);
        return;
    }
    if (!window.pluginAPI) {
        setStatus('Plugin host bridge is unavailable.', true);
        return;
    }
    setStatus('Submitting media job...');
    try {
        await window.pluginAPI.commands.execute('guyantools.bilibili-media.run', request);
        setStatus('Media job submitted.');
    }
    catch (error) {
        setStatus(error instanceof Error ? error.message : 'Media job failed.', true);
    }
});
